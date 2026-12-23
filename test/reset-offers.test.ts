import { afterEach, describe, expect, it } from 'vitest';
import { __setContentForTests, activeResetOffers, isOfferExpired, loadContent, qualifyingResets, resetBoard } from '../src/domain/content';
import { resetEventSchema } from '../src/domain/schema';
import { computeStatus } from '../src/domain/service';
import { DEFAULT_FILTERS } from '../src/domain/filters';
import type { StatusResponse } from '../src/routes/api-schemas';
import { makeEvent, snapshotFor } from './fixtures';
import { json, request } from './helpers';

afterEach(() => __setContentForTests(null));

describe('subscriber-redeemed reset offers', () => {
  const offer = makeEvent({ id: 'saved-reset', kind: 'credit', on: '2026-09-22', resetOffer: { expiresOn: '2026-10-22' }, audience: { scope: 'limited', statement: 'subscription users', plans: 'subscribers' }, windows: ['unspecified'] });

  it('includes the banked reset on the board while keeping applied-reset timing accurate', () => {
    const content = loadContent();
    const status = computeStatus(content, DEFAULT_FILTERS, new Date('2026-09-23T12:00:00Z'));
    expect(status.offers.map((e) => e.id)).toEqual(['2026-09-22-opus-5-5-reset']);
    expect(status.stats.total).toBe(12);
    expect(status.latest?.id).toBe('2026-09-04-max-weekly');
    expect(qualifyingResets(content.events).some((e) => e.resetOffer)).toBe(false);
    expect(status.offers[0]!.windows).toEqual(['unspecified']);
    const board = resetBoard(content.events, new Date('2026-09-23T12:00:00Z'));
    expect(board).toHaveLength(13);
    expect(board[0]!.id).toBe('2026-09-22-opus-5-5-reset');
  });

  it('lists the offer through its stated expiry date but never before announcement or after withdrawal', () => {
    expect(activeResetOffers([offer], new Date('2026-09-21T23:59:59Z'))).toHaveLength(0);
    expect(activeResetOffers([offer], new Date('2026-09-22T12:00:00Z'))).toHaveLength(1);
    expect(activeResetOffers([offer], new Date('2026-10-22T23:59:59Z'))).toHaveLength(1);
    expect(activeResetOffers([offer], new Date('2026-10-23T00:00:00Z'))).toHaveLength(0);
    for (const eventStatus of ['announced', 'cancelled', 'retracted'] as const) {
      expect(activeResetOffers([{ ...offer, eventStatus }], new Date('2026-09-23T12:00:00Z'))).toHaveLength(0);
    }
    expect(activeResetOffers([{ ...offer, editorialStatus: 'draft' }], new Date('2026-09-23T12:00:00Z'))).toHaveLength(0);
  });

  it('keeps an offer with an exact cutoff live until that instant, past midnight UTC', () => {
    const exact = { ...offer, resetOffer: { expiresOn: '2026-12-24', expiresAt: '2026-12-25T07:59:00Z' } };
    expect(activeResetOffers([exact], new Date('2026-12-25T00:01:00Z'))).toHaveLength(1);
    expect(isOfferExpired(exact, new Date('2026-12-25T07:58:59Z'))).toBe(false);
    expect(isOfferExpired(exact, new Date('2026-12-25T07:59:00Z'))).toBe(true);
    expect(activeResetOffers([exact], new Date('2026-12-25T07:59:00Z'))).toHaveLength(0);
  });

  it('records the holiday and Fable 5.2 cutoffs as the stated 11:59 PM Pacific', () => {
    const at = (id: string) => loadContent().events.find((e) => e.id === id)!.resetOffer!.expiresAt;
    expect(at('2026-12-21-holiday-reset-2x-usage')).toBe('2026-12-25T07:59:00Z'); // Dec 24 23:59 PST (UTC-8)
    expect(at('2026-11-09-fable-5-2-resets')).toBe('2027-03-09T07:59:00Z'); // Mar 8 23:59 PST (UTC-8, before Mar 14)
  });

  it('does not imply eligibility for an unspecified reset window', () => {
    const content = snapshotFor([offer]);
    const now = new Date('2026-09-23T12:00:00Z');
    expect(computeStatus(content, { audience: 'max', window: 'any' }, now).offers).toHaveLength(1);
    expect(computeStatus(content, { audience: 'max', window: 'weekly' }, now).offers).toHaveLength(0);
  });

  it('rejects misclassified credits and impossible expiry dates', () => {
    expect(resetEventSchema.safeParse({ ...offer, kind: 'usage_reset' }).success).toBe(false);
    expect(resetEventSchema.safeParse({ ...offer, resetOffer: { expiresOn: '2026-09-21' } }).success).toBe(false);
    expect(resetEventSchema.safeParse({ ...offer, resetOffer: { expiresOn: '2026-02-30' } }).success).toBe(false);
    const withCutoff = (expiresAt: string) => resetEventSchema.safeParse({ ...offer, resetOffer: { expiresOn: '2026-10-22', expiresAt } }).success;
    expect(withCutoff('2026-10-23T06:59:00Z')).toBe(true);
    expect(withCutoff('2026-10-25T06:59:00Z')).toBe(false);
    expect(withCutoff('2026-10-20T06:59:00Z')).toBe(false);
  });

  it('puts banked and applied resets in the same board with labels, expiry and source links', async () => {
    const evergreen = { ...offer, resetOffer: { expiresOn: '2099-10-22' } };
    __setContentForTests(snapshotFor([evergreen, makeEvent({ id: 'applied', at: '2026-09-04T12:00:00Z' })]));
    const html = await (await request('/')).text();
    expect(html).not.toContain('data-role="reset-offer"');
    expect(html).toContain('Banked reset');
    expect(html).toContain('Applied reset');
    const board = html.split('data-role="log"')[1]!.split('</ol>')[0]!;
    expect(board.indexOf('id="event-saved-reset"')).toBeLessThan(board.indexOf('id="event-applied"'));
    expect(board).toContain('Expires Oct 22, 2099');
    expect(html).toContain('<span class="stat-value">2</span>');
    expect(html).toContain('Expires Oct 22, 2099');
    expect(html).toContain('https://claude.ai/settings/usage');
    const status = await json<StatusResponse>('/api/v1/status');
    expect(status.body.data.reset_offers[0]!.reset_offer?.expires_on).toBe('2099-10-22');
    expect(status.body.data.stats.total).toBe(1);
    expect(status.body.data.latest_reset?.id).toBe('applied');
    const filtered = await (await request('/?window=weekly')).text();
    expect(filtered).not.toContain('event-saved-reset');
  });

  it('keeps expired offers in the feed and detail page, with no redeem link or active homepage card', async () => {
    const expired = makeEvent({ id: 'expired-credit', kind: 'credit', on: '2000-01-01', resetOffer: { expiresOn: '2000-02-01' } });
    __setContentForTests(snapshotFor([expired]));
    expect(await (await request('/')).text()).not.toContain('data-role="reset-offer"');
    const home = await (await request('/')).text();
    expect(home).toContain('id="event-expired-credit"');
    expect(home).toContain('Banked reset');
    expect(home).toContain('Expired Feb 1, 2000');
    const page = await (await request('/resets/expired-credit')).text();
    expect(page).toContain('Expired Feb 1, 2000');
    expect(page).not.toContain('href="https://claude.ai/settings/usage"');
    const feed = await (await request('/feed.xml')).text();
    expect(feed).toContain('/resets/expired-credit');
    expect(feed).toContain('Subscriber-redeemed reset credit');
  });

  it('shows a card for every other live offer, soonest expiry first, without repeating the headline', async () => {
    const credit = (id: string, on: string, expiresOn: string) => makeEvent({ id, kind: 'credit', on, resetOffer: { expiresOn } });
    __setContentForTests(snapshotFor([
      credit('headline', '2026-12-21', '2099-01-01'),
      credit('ends-later', '2026-11-10', '2099-03-01'),
      credit('ends-sooner', '2026-11-09', '2099-02-01'),
      credit('ended', '2026-10-01', '2026-10-02'),
    ]));
    const html = await (await request('/')).text();
    const cards = [...html.matchAll(/data-role="reset-offer" data-event-id="([^"]+)"/g)].map((m) => m[1]);
    expect(cards).toEqual(['ends-sooner', 'ends-later']);
    expect(html).toContain('Also available now');
    expect(html.indexOf('data-role="hero"')).toBeLessThan(html.indexOf('data-role="reset-offer"'));
  });

  it('keeps showing a live offer when the newest one has expired', async () => {
    __setContentForTests(snapshotFor([
      makeEvent({ id: 'expired-headline', kind: 'credit', on: '2026-09-22', resetOffer: { expiresOn: '2026-09-23' } }),
      makeEvent({ id: 'still-live', kind: 'credit', on: '2026-09-01', resetOffer: { expiresOn: '2099-03-08', expiresAt: '2099-03-09T07:59:00Z' } }),
    ]));
    const html = await (await request('/')).text();
    expect(html).toContain('data-role="reset-offer" data-event-id="still-live"');
    expect(html).toContain('data-datetime="2099-03-09T07:59:00Z"');
    const status = await json<StatusResponse>('/api/v1/status');
    expect(status.body.data.reset_offers[0]!.reset_offer).toEqual({ expires_on: '2099-03-08', expires_at: '2099-03-09T07:59:00Z' });
  });

  it('applies the plan filter to the extra cards', async () => {
    const credit = (id: string, on: string, plans: Array<'pro' | 'max'>) => makeEvent({ id, kind: 'credit', on, resetOffer: { expiresOn: '2099-01-01' }, audience: { scope: 'limited', statement: 'some plans', plans } });
    __setContentForTests(snapshotFor([credit('for-both', '2026-12-21', ['pro', 'max']), credit('for-max', '2026-11-09', ['max'])]));
    expect(await (await request('/?audience=max')).text()).toContain('data-role="reset-offer" data-event-id="for-max"');
    expect(await (await request('/?audience=pro')).text()).not.toContain('data-role="reset-offer"');
  });
});
