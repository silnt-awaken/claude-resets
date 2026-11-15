# AdSense review remediation — October 17, 2026

The account's site detail reported **Needs attention / Low value content**, last updated October 15. Google did not identify individual URLs or provide a minimum article count. These changes address usefulness and navigation rather than adding generic posts or changing review status cosmetically.

## Reader-facing changes

- `/tools`: a server-rendered troubleshooter for session, weekly, length, API, outage and banked-reset messages, with specific next steps and official references. Works without JavaScript.
- Private reset-time planner: accepts actual account timestamps, selects the later blocking time, shows the device timezone, handles passed dates, and optionally remembers times locally. Does not access Claude accounts or submit entered dates. Clear removes stored data.
- `/reset-history`: original analysis computed from the shared verified dataset, with applied/banked monthly counts, interval sample size, known uncertainty, coverage limits and links back to evidence. No reset predictions or invented data.
- Homepage entry point, footer navigation on every locale, sitemap entries, canonical English URLs without nonexistent translations, editor/correction contact and planner privacy disclosure.
- Empty sponsorship invitation removed; actual active sponsors still render.

## References checked

- Google: https://support.google.com/adsense/answer/7299563 (original value, useful navigation and visitor experience).
- Anthropic usage/length: https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work
- Usage best practices: https://support.claude.com/en/articles/9797557-usage-limit-best-practices
- Claude Code: https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-or-max-plan
- Paid usage: https://support.claude.com/en/articles/12429409-manage-usage-credits-for-paid-claude-plans
- API limits: https://platform.claude.com/docs/en/api/rate-limits

## Verification

Run `npm run check` and `node scripts/verify-reader-tools.mjs` against local development. The browser script checks actual form navigation, later timestamp selection, past dates, opt-in storage, reload/clear behavior, no-JavaScript fallback, 360/390/768/1440 widths and dark mode. Screenshots remain under ignored `outputs/reader-tools/`. It blocks third-party requests to avoid test advertising impressions.

Deploy silently with `node node_modules/tsx/dist/cli.mjs scripts/deploy.ts --no-announcement` (or equivalent `npx tsx`), verify the reported Worker version against `/api/v1/build` and verify new public routes/assets before resubmitting in AdSense. Approval remains Google's decision; deployment is not approval. Do not repeatedly resubmit while review is pending.

## Follow-up — November 15, 2026

The re-review after the changes above came back **Needs attention / Low value content** on November 3, 2026. The message now also asks for a consistent web presence and sustained genuine user interest. Ads.txt shows "Not found" in AdSense even though `https://clauderesets.com/ads.txt` and the `www` copy serve the correct line; AdSense typically reports that until a site is approved.

Changes:

- The paid-entry reader draw (goal card, `goal.js`, wallet settings) was removed from the homepage and every page except the ad-free `/goal`. A random draw with a paid entry is lottery-like content and should not sit next to ads.
- Reset pages that only restate the source announcement (no editor `notes`) are now `noindex,follow` and are left out of the sitemap in all five locales. On this date that covered 12 short usage-reset pages, or 60 URLs. `/support` (a tip link) got the same treatment. The sitemap went from 132 to 67 URLs. The pages stay public and linked from the archive.

Before requesting another review: expand the main reset pages with original context, keep adding new resets promptly, and give the changes a few weeks to be recrawled while user interest builds. Don't resubmit repeatedly.
