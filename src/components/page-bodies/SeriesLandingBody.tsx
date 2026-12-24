import Link from 'next/link';
import { getSeriesData, getSeriesLandingPosts } from '@/lib/content/series';
import { getTranslator } from '@/lib/i18n';
import { getPostUrl, getPostUrlInCollection, getSeriesUrl } from '@/lib/urls';
import { FullscreenIcon } from '@/components/ui/icons';
import SeriesListing from './SeriesListing';

interface SeriesLandingBodyProps {
  locale: string;
  seriesSlug: string;
  page: number;
}

/**
 * Shared body for the canonical series landing page (`/series/<slug>`),
 * page 1 and page N. Page 1 is the one in the search index, and has the
 * start-reading / immersive CTAs.
 */
export default function SeriesLandingBody({ locale, seriesSlug, page }: SeriesLandingBodyProps) {
  return (
    <SeriesListing
      locale={locale}
      seriesSlug={seriesSlug}
      page={page}
      basePath={getSeriesUrl(seriesSlug)}
      indexed={page === 1}
      actions={page === 1 && <StartReading locale={locale} seriesSlug={seriesSlug} />}
    />
  );
}

function StartReading({ locale, seriesSlug }: { locale: string; seriesSlug: string }) {
  const { t } = getTranslator(locale);
  const series = getSeriesData(seriesSlug, locale);
  const posts = getSeriesLandingPosts(seriesSlug, locale);
  if (posts.length === 0) return null;

  // Pick the first installment respecting sort order:
  // date-desc (default) → oldest is last; date-asc/manual → oldest/first is [0]
  const isCollection = series?.type === 'collection';
  const oldestFirst = isCollection || series?.sort === 'date-asc' || series?.sort === 'manual';
  const firstPost = oldestFirst ? posts[0] : posts[posts.length - 1];
  const primaryHref = isCollection ? getPostUrlInCollection(firstPost, seriesSlug) : getPostUrl(firstPost);
  // primaryHref already carries `?collection=<slug>` for collection
  // contexts (see getPostUrlInCollection), so naïvely appending
  // `?immersive=1` would produce an invalid double-`?` URL and the
  // flag handler would never fire. Use the right separator.
  const immersiveHref = `${primaryHref}${primaryHref.includes('?') ? '&' : '?'}immersive=1`;
  return (
    <div data-pagefind-ignore className="mt-6 flex flex-wrap items-center justify-center gap-3">
      <Link
        href={primaryHref}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-accent text-accent-contrast text-sm font-medium hover:bg-accent/90 transition-colors no-underline"
      >
        {t('start_reading')}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </Link>
      {/* Secondary CTA — opens the first post of the series in immersive mode.
          The `?immersive=1` query param is read by ImmersiveReadingProvider
          on mount, which calls enter() then strips the flag from the URL
          so back-navigation doesn't re-trigger it. */}
      <Link
        href={immersiveHref}
        className="inline-flex items-center gap-2 px-5 py-2.5 border border-line-strong text-foreground/80 hover:text-accent hover:border-accent/50 rounded-full text-sm font-medium no-underline transition-colors"
      >
        <FullscreenIcon width="14" height="14" aria-hidden="true" />
        {t('immersive_reading')}
      </Link>
    </div>
  );
}
