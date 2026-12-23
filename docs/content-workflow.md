# Content workflow

## Short notices

Use `content/notices.json` for timely community reports or official feature announcements that do not qualify as a perk or reset. The homepage shows only the newest active notice in a collapsed, dismissible strip. Supply all five languages, an evidence link, and an official Claude action link. Use `sourceType: "official"` for a verified official announcement; omitted values retain the community report label. `actionLabel: "projects"` labels a Projects action, and optional `guideUrl` links to an official guide. Dismissal persists locally for that notice ID. Both server rendering and the client hide notices once `displayUntil` passes; future and inactive notices remain hidden.

`displayUntil` is an editorial removal time, not the reported offer's deadline. If a deadline or eligibility is unconfirmed, say that explicitly and avoid a countdown. Delete a notice from the file once it has expired; git keeps the history. Notices do not enter perks, reset statistics, feeds or push alerts. Run `npm run check`, then `npm run deploy`.

Everything editorial is manual and local. Git holds the editorial inputs (`content/*.json`); the deployed Worker serves exactly the content bundled at deploy time; D1 holds the ledger of what was published and alerted so alerts never replay.

Nothing here talks to X programmatically: you read the post, you record the facts, you copy a draft to X yourself.

## Adding a reset (the normal path)

1. **Inspect the original source.** Open the post on X. Confirm who posted it, what it says about audience and windows, and whether it describes a reset as applied ("we've reset") or a promise ("we will reset").
2. **Create a draft** from the URL and the facts you read:

   ```bash
   npm run content:new -- --url "https://x.com/ClaudeDevs/status/2094856679250919746" --title "5-hour and weekly limits reset for all users" --summary "ClaudeDevs announced that, alongside the Fable 5.1 release, 5-hour and weekly limits were reset for all users." --audience "all users" --plans all --windows five_hour,weekly --excerpt "With Fable 5.1 out today, we've also reset 5-hour and weekly limits for all users."
   ```

   The command decodes the exact UTC time from the post id, matches the author to `content/sources.json`, and inserts a **draft** (`editorialStatus: draft`, `verificationStatus: needs_review`) at the top of `content/resets.json`. Options: `--plans pro,max` for plan-limited resets, `--plans subscribers`, `--plans unspecified`; `--scope broad|limited`; `--windows unspecified` when the post does not name windows; `--status announced --stated-at <ISO>` or `--stated-window "later today"` for a promised reset; `--on YYYY-MM-DD --tz unknown` when only a date is known; `--kind policy_change|limit_increase|credit|incident` for non-reset announcements; `--role relay` when the post relays someone else's announcement (add the original as another source by editing the JSON).
3. **Edit the draft** in `content/resets.json`: add the four translations (`zh-CN`, `zh-TW`, `ja`, `ko`) with `translationStatus: authored`, add relay sources if any, then set `editorialStatus: published` and `verificationStatus: verified`. Write `notes` with original context the source post does not give: who qualifies and how to check, deadlines, how it compares with earlier resets. **A reset page without `notes` is served `noindex` and left out of the sitemap** (in every locale), because a page that only restates the announcement counts as thin content for search and AdSense (`isSearchIndexed` in `src/domain/content.ts`). The page stays public and linked either way. Adding notes to an older event later makes it indexable again; treat that as an ordinary content edit. Separate paragraphs with a blank line (`\n\n`). Translate the notes too, as `translations.<locale>.notes` with the same paragraphs. A missing translation falls back to the English notes, and `content:validate` warns about it.
4. **Validate**: `npm run content:validate` (schema, scopes, URLs, time precision, translations, duplicate source URLs, unknown source ids).
5. **Preview**: `npm run content:preview -- --event <id>` prints the hero, statistics, calendar placement and the change versus what is currently deployed.
6. **Commit and deploy**: `git commit -am "Add reset <id>" && npm run deploy`. The site now shows the event, the feeds include it, the API serves it. Nothing has been alerted yet.
7. **Publish (record + alert)**: `npm run content:publish -- --event <id> --env production --yes` with `CONTENT_PUBLISH_TOKEN` exported in your shell. The server checks that the deployed copy matches your local copy (otherwise `409 content_mismatch`: deploy first), records the publication, and creates **one** browser alert for subscribers who existed at that moment. Re-running the same command is safe: it reports `alreadyRecorded` and creates nothing.
   - Alerts are created for confirmed resets: applied ones (`usage_reset`) and banked ones (`credit` with a `resetOffer` that has not expired). Policy changes, incidents, other credits and announced-but-unconfirmed resets never alert.
   - If the announcement is older than `ALERT_MAX_AGE_HOURS` (default 72), the alert is suppressed with a reason; pass `--late` only if you really want to notify about an old reset.
   - Use `--no-alert` for a silent publication.
8. **Optional X draft**: `npm run x:draft -- --event <id>` prints copyable text (scope, source link, event URL; counted with X's 23-character URL rule). Post it yourself; nothing is sent.

## Confirming an announced reset

### Subscriber-redeemed reset credits

For a saved reset the subscriber must redeem, use `kind: credit`, `allocation: subscription_usage`, and `resetOffer: { expiresOn: "YYYY-MM-DD", expiresAt: "<UTC instant>" }`. `expiresOn` is the date as the source states it. Add `expiresAt` whenever the source states a time and timezone, converted exactly ("December 24 at 11:59 PM PT" is `2026-12-25T07:59:00Z`); without it the offer ends at midnight UTC after the stated date, which is hours too early for a Pacific deadline. Set `eventStatus: confirmed` only when the offer itself is confirmed, without claiming the subscriber used it. Record evidence for the expiry separately from the public announcement when needed. Leave reset windows unspecified unless a source states them.

The newest reset is the homepage headline, and every other offer that can still be redeemed gets its own card under it, soonest expiry first. Offers appear in API/MCP `reset_offers` until they expire, and remain in RSS/JSON feeds and their detail pages afterward. They do not change the applied-reset history, calendar, or statistics. Publishing one alerts subscribers once, like an applied reset; when one announcement is split into several offers, publish the main one normally and the others with `--no-alert` so nobody is pinged twice. An alert still queued when the offer expires is dropped. An exact cutoff is shown in the reader's local time; a date-only expiry is shown as the date, with no invented cutoff time.

### Automatically applied resets

Publish the announcement with `--status announced` first (no alert). When the source confirms it happened, edit the event: `eventStatus: confirmed`, remove `schedule`, bump `revision` and `alertRevision`, update `revisedAt`, deploy, then `content:publish` again. The transition to confirmed creates the reset alert, with the cutoff at that publication time, so people who subscribed between the announcement and the confirmation are included.

## Perks (official offers and programs)

`content/perks.json` lists official Claude offers worth claiming, such as a promotional credit or the startups program. Perks are not resets: they never enter the history, statistics, feeds or alerts, and they do not go through `content:publish`. Editing the file and deploying is the whole workflow.

1. **Read the official page** (support.claude.com, claude.com, anthropic.com) and, if there is one, the announcing post. Record what the page states, not what secondary coverage says.
2. **Add an entry**: `id`, `kind` (`credit` or `program`), `title`, `value` (the headline figure), `summary`, `eligibility`, `steps` (1–5), `cta` (`url` on claude.ai, claude.com or anthropic.com only; `action` `claim` or `apply`), `announcedOn`, `sources` (official pages or x.com posts, optional short `excerpt`), `verifiedAt`, `verificationMethod`, `active`, `priority`, and the four translations with the same number of steps.
3. **Deadlines are UTC instants.** Convert the stated cutoff exactly, minding daylight saving: "October 7 at 11:59 PM PT" is `2026-10-08T06:59:00Z` (PDT, UTC-7); "November 4 at 11:59 PM PT" is `2026-11-05T07:59:00Z` (PST, UTC-8, after the November 1 change). `closesAt` is the claim/apply deadline, `expiresAt` when a claimed credit stops working; use `null` when the source states none, never a guess.
4. `npm run content:validate`, then deploy.

The homepage shows open perks (soonest deadline first) with a live countdown, and a pill at the top for any perk closing within 72 hours. At its deadline a card flips to closed in the browser and drops off the homepage on the next render; `/perks` keeps it under "Closed offers". Set `active: false` to withdraw a perk everywhere if Anthropic pulls it.

## Correcting or retracting

1. Edit the event: bump `revision` and `revisedAt`; for a scope change or retraction add `correction: { kind: 'correction' | 'retraction', reason, at }` and set `eventStatus: retracted` or `cancelled` when appropriate. A retracted event stays on its page with its reason and leaves the count.
2. Deploy.
3. `npm run content:correct -- --event <id>` records the correction silently. Add `--alert-correction` (and bump `alertRevision`) only when subscribers should be told; a clearly labelled "[Correction]" push goes to the recipients of the original alert who are still subscribed. Routine wording fixes stay silent.

## Historical backfill

`npm run content:backfill -- --event <id>` (or `--all`) records events as history. Backfill never enqueues alerts, and it permanently marks the event so a later default publish cannot alert for it either. Use it for the initial seed and any old announcements you add later.

## Recording a source review

`npm run sources:review -- --note "Checked all seven accounts"` sets `lastReviewedAt` on every account and the editorial last-check timestamp in `content/review.json`. `--id <sourceId>` reviews one account; `--inactive <sourceId>` marks an account inactive without rewriting its past authorship. Deploy to publish the new date. Page renders, API calls and deployments never change this timestamp.

## Export and restore

`npm run content:export -- --env production` writes `exports/<stamp>/content/*.json` plus the D1 ledger (publications, alerts, job counts). `npm run content:export -- --restore exports/<stamp>` copies the content files back; review with `git diff`, then deploy.

## Worked local example (cannot reach production)

```bash
npm run dev                                   # terminal 1, http://localhost:8787
npm run content:validate
npm run content:preview -- --event 2026-09-04-max-weekly
npm run content:backfill -- --all             # seed the local ledger, zero alerts
npm run outbox                                # shows publications and no jobs
npm run x:draft -- --event 2026-09-04-max-weekly
```

Local commands target `http://localhost:8787` with the token from `.dev.vars`. Production requires `--env production --yes` and the token in your shell, so nothing reaches production by accident.

## Rules the server enforces

- `editorialStatus` published requires `verificationStatus` verified, an original source, four translations.
- `announced` events need a `schedule`; `cancelled`/`retracted` events need a `correction`.
- One source URL can belong to one event only (several posts about one reset are merged, never counted twice).
- Publication records are unique per `(event, revision)`; a different content hash for the same revision is rejected (`409 revision_conflict`).
- Alerts are unique per `(event, alertRevision, kind)`.
