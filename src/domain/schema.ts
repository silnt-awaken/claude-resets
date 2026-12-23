// Content validation. Runs on the bundled content at startup, in `npm run content:validate`,
// and on the private publication endpoint.

import { z } from 'zod';
import { LOCALES, type Perk, type ResearchCandidate, type ResetEvent, type ReviewState, type SiteNotice, type Sponsor, type SourceAccount } from './types';

const isoDateTime = z.iso.datetime({ message: 'must be an ISO 8601 UTC timestamp ending in Z' });
const isoDate = z.iso.date({ message: 'must be a YYYY-MM-DD date' });
const httpsUrl = z.url().refine((u) => u.startsWith('https://'), { message: 'must be an https URL' });
const otherLocales = LOCALES.filter((l) => l !== 'en') as readonly ('zh-CN' | 'zh-TW' | 'ja' | 'ko')[];

const translationSchema = z.object({ title: z.string().min(1).max(200), summary: z.string().min(1).max(2000) });
const eventTranslationSchema = translationSchema.extend({ notes: z.string().min(1).max(4000).optional() });

const eventSourceSchema = z.object({
  url: httpsUrl,
  sourceId: z.string().min(1),
  handle: z.string().min(1).max(50),
  displayName: z.string().min(1).max(100),
  kind: z.enum(['x_post', 'web_page', 'status_page']),
  role: z.enum(['original', 'relay']),
  postedAt: isoDateTime.optional(),
  excerpt: z.string().max(500).optional(),
  evidenceSummary: z.string().min(1).max(500),
  verificationMethod: z.string().min(1).max(500),
  verifiedAt: z.string().min(4),
});

const eventTimeSchema = z
  .object({
    precision: z.enum(['exact', 'date']),
    announcedAt: isoDateTime.optional(),
    announcedOn: isoDate.optional(),
    dateTimezone: z.string().optional(),
    utcDayResolved: z.boolean().optional(),
  })
  .superRefine((t, ctx) => {
    if (t.precision === 'exact' && !t.announcedAt) ctx.addIssue({ code: 'custom', message: 'exact precision requires announcedAt' });
    if (t.precision === 'date' && !t.announcedOn) ctx.addIssue({ code: 'custom', message: 'date precision requires announcedOn' });
    if (t.precision === 'date' && !t.dateTimezone) ctx.addIssue({ code: 'custom', message: 'date precision requires dateTimezone (UTC, an IANA zone, or unknown)' });
    if (t.precision === 'exact' && t.announcedOn) ctx.addIssue({ code: 'custom', message: 'exact precision must not also carry announcedOn' });
  });

const planSchema = z.enum(['free', 'pro', 'max', 'ultra', 'team', 'enterprise']);

const audienceSchema = z.object({
  scope: z.enum(['broad', 'limited', 'unspecified']),
  statement: z.string().min(1).max(300),
  plans: z.union([z.literal('all'), z.literal('subscribers'), z.literal('unspecified'), z.array(planSchema).min(1)]),
  exclusions: z.string().max(300).optional(),
});

export const resetEventSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{2,80}$/, 'id must be a lowercase slug'),
    kind: z.enum(['usage_reset', 'limit_increase', 'credit', 'policy_change', 'incident']),
    editorialStatus: z.enum(['draft', 'published', 'withdrawn']),
    verificationStatus: z.enum(['needs_review', 'verified']),
    eventStatus: z.enum(['announced', 'confirmed', 'cancelled', 'retracted']),
    title: z.string().min(1).max(200),
    summary: z.string().min(1).max(2000),
    originalLanguage: z.literal('en'),
    translations: z.object({
      'zh-CN': eventTranslationSchema.optional(),
      'zh-TW': eventTranslationSchema.optional(),
      ja: eventTranslationSchema.optional(),
      ko: eventTranslationSchema.optional(),
    }),
    translationStatus: z.enum(['authored', 'machine', 'none']),
    time: eventTimeSchema,
    effectiveAt: isoDateTime.nullable().optional(),
    effectiveNote: z.string().max(300).optional(),
    resetOffer: z.object({ expiresOn: isoDate, expiresAt: isoDateTime.optional() }).optional(),
    schedule: z
      .object({ statedAt: isoDateTime.nullable(), statedWindow: z.string().max(300).nullable(), note: z.string().max(300).optional() })
      .optional(),
    allocation: z.enum(['subscription_usage', 'api', 'unspecified']),
    audience: audienceSchema,
    windows: z.array(z.enum(['five_hour', 'weekly', 'other', 'unspecified'])).min(1),
    sources: z.array(eventSourceSchema).min(1),
    firstPublishedAt: isoDateTime,
    revisedAt: isoDateTime,
    revision: z.number().int().min(1),
    alertRevision: z.number().int().min(1),
    correction: z.object({ kind: z.enum(['correction', 'retraction']), reason: z.string().min(1).max(1000), at: isoDateTime }).optional(),
    relatedEventIds: z.array(z.string()).optional(),
    // Editor's original context; blank lines separate paragraphs on the reset page.
    notes: z.string().max(4000).optional(),
  })
  .superRefine((e, ctx) => {
    if (e.resetOffer && (e.kind !== 'credit' || e.allocation !== 'subscription_usage'))
      ctx.addIssue({ code: 'custom', message: `${e.id}: reset offers must be subscription usage credits, not applied resets` });
    const announcedDay = e.time.announcedOn ?? e.time.announcedAt?.slice(0, 10);
    if (e.resetOffer && announcedDay && e.resetOffer.expiresOn < announcedDay)
      ctx.addIssue({ code: 'custom', message: `${e.id}: reset offer expires before its announcement` });
    if (e.resetOffer?.expiresAt) {
      // The stated date in any timezone (UTC-12 to UTC+14) spans this range of UTC instants.
      const day = Date.parse(`${e.resetOffer.expiresOn}T00:00:00Z`);
      const at = Date.parse(e.resetOffer.expiresAt);
      if (at < day - 14 * 3_600_000 || at > day + 36 * 3_600_000)
        ctx.addIssue({ code: 'custom', message: `${e.id}: resetOffer.expiresAt does not fall on expiresOn in any timezone` });
    }
    if (e.eventStatus === 'announced' && !e.schedule) ctx.addIssue({ code: 'custom', message: `${e.id}: announced events need a schedule (statedAt/statedWindow)` });
    if (e.schedule && !e.schedule.statedAt && !e.schedule.statedWindow) ctx.addIssue({ code: 'custom', message: `${e.id}: schedule must state a time (statedAt) or an approximate window (statedWindow)` });
    if ((e.eventStatus === 'cancelled' || e.eventStatus === 'retracted') && !e.correction) ctx.addIssue({ code: 'custom', message: `${e.id}: cancelled/retracted events need a correction with a reason` });
    if (e.correction?.kind === 'retraction' && e.eventStatus !== 'retracted') ctx.addIssue({ code: 'custom', message: `${e.id}: a retraction correction requires eventStatus retracted` });
    if (e.editorialStatus === 'published' && e.verificationStatus !== 'verified') ctx.addIssue({ code: 'custom', message: `${e.id}: published events must be verified` });
    if (e.editorialStatus === 'published') {
      for (const l of otherLocales) if (!e.translations[l]) ctx.addIssue({ code: 'custom', message: `${e.id}: published events need a ${l} translation` });
    }
    for (const l of otherLocales) {
      if (e.translations[l]?.notes && !e.notes) ctx.addIssue({ code: 'custom', message: `${e.id}: ${l} notes need English notes to translate` });
    }
    if (e.windows.includes('unspecified') && e.windows.length > 1) ctx.addIssue({ code: 'custom', message: `${e.id}: 'unspecified' window cannot be combined with named windows` });
    if (e.sources.filter((s) => s.role === 'original').length === 0 && e.editorialStatus === 'published')
      ctx.addIssue({ code: 'custom', message: `${e.id}: published events need at least one original source` });
    if (e.alertRevision > e.revision) ctx.addIssue({ code: 'custom', message: `${e.id}: alertRevision cannot exceed revision` });
    if (Date.parse(e.revisedAt) < Date.parse(e.firstPublishedAt)) ctx.addIssue({ code: 'custom', message: `${e.id}: revisedAt precedes firstPublishedAt` });
  });

export const sourceAccountSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  handle: z.string().regex(/^[A-Za-z0-9_]{1,15}$/, 'must be an X handle without @'),
  displayName: z.string().min(1).max(100),
  profileUrl: httpsUrl,
  classification: z.enum(['official', 'team_member', 'relay']),
  priority: z.enum(['primary', 'additional', 'context', 'optional']),
  relevance: z.string().min(1).max(500),
  relevanceTranslations: z.object({ 'zh-CN': z.string().optional(), 'zh-TW': z.string().optional(), ja: z.string().optional(), ko: z.string().optional() }),
  affiliationEvidenceUrl: httpsUrl,
  affiliationEvidenceNote: z.string().min(1).max(500),
  resetEvidenceUrls: z.array(httpsUrl),
  verificationMethod: z.string().min(1).max(500),
  lastReviewedAt: isoDate,
  active: z.boolean(),
  limitations: z.string().max(500).optional(),
});

export const sponsorSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{2,40}$/),
  name: z.string().min(1).max(60),
  tagline: z.string().min(1).max(120),
  logo: z.string().regex(/^\/[A-Za-z0-9_./-]+\.(png|svg|webp|jpg)$/).nullable(),
  url: httpsUrl,
  active: z.boolean(),
  startsAt: isoDateTime.nullable(),
  endsAt: isoDateTime.nullable(),
  priority: z.number().int(),
});

/** Hosts a perk may send readers to: Anthropic's own properties only, so a typo can never point at a lookalike. */
export const OFFICIAL_PERK_HOSTS = ['claude.ai', 'claude.com', 'anthropic.com'] as const;
const PERK_SOURCE_HOSTS = [...OFFICIAL_PERK_HOSTS, 'x.com'] as const;

function hostIn(url: string, hosts: readonly string[]): boolean {
  try {
    const host = new URL(url).hostname;
    return hosts.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

const perkTextSchema = z.object({
  title: z.string().min(1).max(120),
  value: z.string().min(1).max(80),
  summary: z.string().min(1).max(600),
  eligibility: z.string().min(1).max(400),
  steps: z.array(z.string().min(1).max(240)).min(1).max(5),
});

export const perkSchema = perkTextSchema
  .extend({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{2,60}$/, 'id must be a lowercase slug'),
    kind: z.enum(['credit', 'program']),
    cta: z.object({
      url: httpsUrl.refine((u) => hostIn(u, OFFICIAL_PERK_HOSTS), { message: `must be on ${OFFICIAL_PERK_HOSTS.join(', ')}` }),
      action: z.enum(['claim', 'apply']),
    }),
    closesAt: isoDateTime.nullable(),
    expiresAt: isoDateTime.nullable(),
    announcedOn: isoDate,
    sources: z
      .array(
        z.object({
          url: httpsUrl.refine((u) => hostIn(u, PERK_SOURCE_HOSTS), { message: `must be on ${PERK_SOURCE_HOSTS.join(', ')}` }),
          label: z.string().min(1).max(80),
          excerpt: z.string().max(300).optional(),
        }),
      )
      .min(1),
    verifiedAt: isoDate,
    verificationMethod: z.string().min(1).max(500),
    translations: z.object({ 'zh-CN': perkTextSchema, 'zh-TW': perkTextSchema, ja: perkTextSchema, ko: perkTextSchema }),
    active: z.boolean(),
    priority: z.number().int(),
  })
  .superRefine((p, ctx) => {
    if (p.closesAt && p.expiresAt && Date.parse(p.expiresAt) < Date.parse(p.closesAt))
      ctx.addIssue({ code: 'custom', message: `${p.id}: expiresAt precedes closesAt` });
    if (p.closesAt && p.closesAt.slice(0, 10) < p.announcedOn) ctx.addIssue({ code: 'custom', message: `${p.id}: closesAt precedes announcedOn` });
    for (const l of otherLocales) {
      if (p.translations[l].steps.length !== p.steps.length) ctx.addIssue({ code: 'custom', message: `${p.id}: ${l} has ${p.translations[l].steps.length} steps, English has ${p.steps.length}` });
    }
  });

export const researchCandidateSchema = z.object({
  id: z.string().min(1),
  url: httpsUrl,
  note: z.string().min(1).max(1000),
  status: z.enum(['unresolved', 'resolved', 'rejected']),
  resolution: z.string().max(1000).optional(),
});

export const reviewStateSchema = z.object({ lastSourceReviewAt: isoDateTime, note: z.string().max(500) });

const noticeTextSchema = z.object({ title: z.string().min(1).max(120), summary: z.string().min(1).max(700) });
export const siteNoticeSchema = noticeTextSchema.extend({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{2,60}$/),
  active: z.boolean(),
  startsAt: isoDateTime,
  displayUntil: isoDateTime,
  sourceType: z.enum(['community', 'official']).optional(),
  actionLabel: z.enum(['account', 'projects']).optional(),
  sourceUrl: httpsUrl,
  actionUrl: httpsUrl.refine((u) => hostIn(u, OFFICIAL_PERK_HOSTS), { message: 'notice actions must link to an official Claude property' }),
  guideUrl: httpsUrl.refine((u) => hostIn(u, OFFICIAL_PERK_HOSTS), { message: 'notice guides must link to an official Claude property' }).optional(),
  translations: z.object({ 'zh-CN': noticeTextSchema, 'zh-TW': noticeTextSchema, ja: noticeTextSchema, ko: noticeTextSchema }),
}).refine((n) => Date.parse(n.displayUntil) > Date.parse(n.startsAt), { message: 'displayUntil must follow startsAt' });

export interface RawContent {
  events: unknown;
  sources: unknown;
  sponsors: unknown;
  perks: unknown;
  notices?: unknown;
  research: unknown;
  review: unknown;
}

export interface ValidatedContent {
  events: ResetEvent[];
  sources: SourceAccount[];
  sponsors: Sponsor[];
  perks: Perk[];
  notices: SiteNotice[];
  research: ResearchCandidate[];
  review: ReviewState;
}

export type ValidationResult = { ok: true; data: ValidatedContent; warnings: string[] } | { ok: false; errors: string[]; warnings: string[] };

function issuesToStrings(prefix: string, error: z.ZodError): string[] {
  return error.issues.map((i) => `${prefix}${i.path.length ? ` [${i.path.join('.')}]` : ''}: ${i.message}`);
}

/** Validate every content file plus the cross-file rules (unique ids, known sources, no duplicate evidence URLs). */
export function validateContent(raw: RawContent): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const events = z.array(resetEventSchema).safeParse(raw.events);
  const sources = z.array(sourceAccountSchema).safeParse(raw.sources);
  const sponsors = z.array(sponsorSchema).safeParse(raw.sponsors);
  const perks = z.array(perkSchema).safeParse(raw.perks);
  const notices = z.array(siteNoticeSchema).safeParse(raw.notices ?? []);
  const research = z.array(researchCandidateSchema).safeParse(raw.research);
  const review = reviewStateSchema.safeParse(raw.review);

  if (!events.success) errors.push(...issuesToStrings('resets.json', events.error));
  if (!sources.success) errors.push(...issuesToStrings('sources.json', sources.error));
  if (!sponsors.success) errors.push(...issuesToStrings('sponsors.json', sponsors.error));
  if (!perks.success) errors.push(...issuesToStrings('perks.json', perks.error));
  if (!notices.success) errors.push(...issuesToStrings('notices.json', notices.error));
  if (!research.success) errors.push(...issuesToStrings('research-queue.json', research.error));
  if (!review.success) errors.push(...issuesToStrings('review.json', review.error));
  if (!events.success || !sources.success || !sponsors.success || !perks.success || !notices.success || !research.success || !review.success) {
    return { ok: false, errors, warnings };
  }

  const sourceIds = new Set(sources.data.map((s) => s.id));
  const seenIds = new Set<string>();
  const seenUrls = new Map<string, string[]>();
  const byId = new Map(events.data.map((x) => [x.id, x]));
  // One announcement can grant distinct offers (different audiences or expiries). Those records may share
  // evidence only when each names the other in relatedEventIds; otherwise a shared URL means a double count.
  const linked = (a: string, b: string) => !!byId.get(a)?.relatedEventIds?.includes(b) && !!byId.get(b)?.relatedEventIds?.includes(a);
  for (const e of events.data) {
    if (seenIds.has(e.id)) errors.push(`resets.json: duplicate event id ${e.id}`);
    seenIds.add(e.id);
    for (const s of e.sources) {
      if (!sourceIds.has(s.sourceId)) errors.push(`${e.id}: unknown sourceId ${s.sourceId} (add it to sources.json)`);
      const priors = seenUrls.get(s.url) ?? [];
      const unlinked = priors.find((p) => p !== e.id && !linked(p, e.id));
      if (unlinked) errors.push(`${e.id}: source URL ${s.url} is already used by ${unlinked}; one real-world event must not be recorded twice (link sibling offers with relatedEventIds on both)`);
      if (!priors.includes(e.id)) seenUrls.set(s.url, [...priors, e.id]);
    }
    for (const rel of e.relatedEventIds ?? []) {
      if (!events.data.some((x) => x.id === rel)) errors.push(`${e.id}: relatedEventIds references unknown event ${rel}`);
    }
    if (e.translationStatus === 'machine') warnings.push(`${e.id}: translations are machine-generated and not reviewed`);
    if (e.editorialStatus === 'published' && e.notes) {
      const missing = otherLocales.filter((l) => !e.translations[l]?.notes);
      if (missing.length) warnings.push(`${e.id}: notes are not translated for ${missing.join(', ')} (English notes are shown there)`);
    }
  }
  const seenSlugs = new Set<string>();
  for (const s of sponsors.data) {
    if (seenSlugs.has(s.slug)) errors.push(`sponsors.json: duplicate slug ${s.slug}`);
    seenSlugs.add(s.slug);
  }
  const seenPerks = new Set<string>();
  const seenNotices = new Set<string>();
  for (const n of notices.data) {
    if (seenNotices.has(n.id)) errors.push(`notices.json: duplicate id ${n.id}`);
    seenNotices.add(n.id);
  }
  for (const p of perks.data) {
    if (seenPerks.has(p.id)) errors.push(`perks.json: duplicate id ${p.id}`);
    seenPerks.add(p.id);
  }
  const seenHandles = new Set<string>();
  const seenSourceIds = new Set<string>();
  for (const s of sources.data) {
    const h = s.handle.toLowerCase();
    if (seenHandles.has(h)) errors.push(`sources.json: duplicate handle ${s.handle}`);
    seenHandles.add(h);
    if (seenSourceIds.has(s.id)) errors.push(`sources.json: duplicate source id ${s.id}`);
    seenSourceIds.add(s.id);
  }

  if (errors.length) return { ok: false, errors, warnings };
  return {
    ok: true,
    warnings,
    data: {
      events: events.data as ResetEvent[],
      sources: sources.data as SourceAccount[],
      sponsors: sponsors.data as Sponsor[],
      perks: perks.data as Perk[],
      notices: notices.data as SiteNotice[],
      research: research.data as ResearchCandidate[],
      review: review.data as ReviewState,
    },
  };
}
