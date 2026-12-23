import type { FC } from 'hono/jsx';
import { isOfferExpired } from '../domain/content';
import type { ResetEvent } from '../domain/types';
import { localizePath } from '../i18n';
import { OfferExpiryChip, ScopeChips, localizedTitle, primarySource } from './components';
import { ArrowIcon } from './icons';
import type { PageContext } from './layout';

const USAGE_URL = 'https://claude.ai/settings/usage';

/** The offer panel on a reset's own page. */
export const ResetOfferCard: FC<{ ctx: PageContext; e: ResetEvent }> = ({ ctx, e }) => {
  if (!e.resetOffer) return null;
  const { t, locale, now } = ctx;
  const redeemable = e.eventStatus === 'confirmed' && !isOfferExpired(e, now);
  return (
    <aside class="reset-offer" data-role="reset-offer" aria-labelledby={`offer-${e.id}`}>
      <div class="badge-row">
        <span class="chip chip--sun">{t.resetOffer.label}</span>
        <OfferExpiryChip ctx={ctx} e={e} />
      </div>
      <h2 id={`offer-${e.id}`}>{localizedTitle(e, locale)}</h2>
      <p class="reset-offer-note">{t.resetOffer.note}</p>
      <div class="hero-links">
        {redeemable ? (
          <a class="btn btn--sun" href={USAGE_URL} target="_blank" rel="noopener noreferrer">
            {t.hero.checkUsage} <ArrowIcon />
          </a>
        ) : null}
        <a class="btn" href={primarySource(e).url} target="_blank" rel="noopener noreferrer">
          {t.hero.viewAnnouncement} <ArrowIcon />
        </a>
      </div>
    </aside>
  );
};

/** Homepage: every other offer that can still be redeemed, under the headline card. */
export const LiveOffers: FC<{ ctx: PageContext; offers: ResetEvent[] }> = ({ ctx, offers }) => {
  if (offers.length === 0) return null;
  const { t, locale } = ctx;
  return (
    <section class="live-offers" aria-labelledby="live-offers-heading">
      <h2 id="live-offers-heading">{t.resetOffer.also}</h2>
      {offers.map((e) => (
        <article class="reset-offer reset-offer--compact" data-role="reset-offer" data-event-id={e.id} aria-labelledby={`offer-${e.id}`}>
          <h3 id={`offer-${e.id}`}>
            <a href={localizePath(locale, `/resets/${e.id}`)}>{localizedTitle(e, locale)}</a>
          </h3>
          <div class="hero-meta">
            <ScopeChips e={e} t={t} hideUnknownWindow />
            <OfferExpiryChip ctx={ctx} e={e} />
          </div>
          <div class="hero-links">
            <a class="btn btn--sun" href={USAGE_URL} target="_blank" rel="noopener noreferrer">
              {t.hero.checkUsage} <ArrowIcon />
            </a>
            <a class="btn" href={localizePath(locale, `/resets/${e.id}`)}>
              {t.resetOffer.details} <ArrowIcon />
            </a>
          </div>
        </article>
      ))}
    </section>
  );
};
