import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import AuthorLinks from '@/components/AuthorLinks';
import CoverImage from '@/components/CoverImage';
import Pagination from '@/components/Pagination';
import SeriesCatalog from '@/components/SeriesCatalog';
import { isDraftVisible } from '@/lib/content/schema';
import { getSeriesData, getSeriesLandingPosts, resolveSeriesAuthors } from '@/lib/content/series';
import { getTranslator } from '@/lib/i18n';
import { firstPage, paginate } from '@/lib/pagination';
import { localizeUrl } from '@/lib/urls';
import { siteConfig } from '../../../site.config';

const PAGE_SIZE = siteConfig.pagination.series;

interface SeriesListingProps {
  locale: string;
  seriesSlug: string;
  page: number;
  /** Path of page 1 without the language prefix: `/series/<slug>`, or `/<prefix>`. */
  basePath: string;
  /** Put the header in the search index. For one page per series only: the others repeat it. */
  indexed?: boolean;
  /** Shown under the description: the landing page's start-reading buttons. */
  actions?: ReactNode;
}

/**
 * A series or collection with its posts, one page of them. The same at both
 * of its addresses: SeriesLandingBody (`/series/<slug>`) and
 * SeriesPrefixListingBody (`/<prefix>`) say what each adds.
 */
export default function SeriesListing({ locale, seriesSlug, page, basePath, indexed = false, actions }: SeriesListingProps) {
  const { t, tWith } = getTranslator(locale);
  const seriesData = getSeriesData(seriesSlug, locale);
  const isCollection = seriesData?.type === 'collection';
  const allPosts = getSeriesLandingPosts(seriesSlug, locale);

  // A series can exist without an index file, through its posts' frontmatter.
  if (seriesData ? !isDraftVisible(seriesData) : allPosts.length === 0) notFound();

  const slice = page === 1 ? firstPage(allPosts, PAGE_SIZE) : paginate(allPosts, page, PAGE_SIZE);
  if (!slice) notFound();
  const { items: posts, totalPages, start } = slice;

  const title = seriesData?.title || seriesSlug.charAt(0).toUpperCase() + seriesSlug.slice(1);

  return (
    <div className="layout-main">
      <header {...(indexed ? { 'data-pagefind-body': '', 'data-pagefind-filter': 'type:Post' } : {})} className="mb-16">
        {seriesData?.coverImage && (
          <div className="relative w-full h-56 md:h-72 mb-10 rounded-2xl overflow-hidden shadow-xl shadow-accent/5">
            <CoverImage
              src={seriesData.coverImage}
              title={title}
              slug={seriesSlug}
              className="w-full h-full object-cover"
              sizes="(min-width: 1200px) 1104px, 100vw"
              // Above-the-fold hero: the page's LCP image.
              loading="eager"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-background/60 to-transparent" />
          </div>
        )}

        <div className="text-center max-w-2xl mx-auto">
          <span data-pagefind-ignore className="badge-accent mb-4">
            {isCollection ? t('collection') : t('series')} • {allPosts.length} {t('parts')}
          </span>
          {page === 1 ? (
            <h1 data-pagefind-meta="title" className="page-title mb-4">{title}</h1>
          ) : (
            <>
              <h1 className="page-title mb-2">{title}</h1>
              <p className="text-base text-muted font-sans mt-1 mb-4">{tWith('page_of_total', { page, total: totalPages })}</p>
            </>
          )}
          {seriesData?.excerpt && (
            <p className="text-lg text-muted font-serif italic leading-relaxed">
              {seriesData.excerpt}
            </p>
          )}
          {actions}
          <AuthorLinks authors={resolveSeriesAuthors(seriesSlug, allPosts, locale)} locale={locale} />
        </div>
      </header>

      <SeriesCatalog posts={posts} locale={locale} startIndex={start} totalPosts={allPosts.length} collectionSlug={isCollection ? seriesSlug : undefined} />

      {(page > 1 || totalPages > 1) && (
        <div className="mt-12">
          <Pagination currentPage={page} totalPages={totalPages} basePath={localizeUrl(basePath, locale)} />
        </div>
      )}
    </div>
  );
}
