import PostsListingBody from '@/components/page-bodies/PostsListingBody';
import SeriesPrefixListingBody from '@/components/page-bodies/SeriesPrefixListingBody';
import { siteConfig } from '../../../../../site.config';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getPostsBasePath } from '@/lib/urls';
import { prefixedPageParams, resolveSeriesListingPrefix } from '@/lib/route-aliases';
import { postsListingMetadata, seriesMetadata } from '@/lib/page-metadata';
import { safeDecodeParam } from '@/lib/route-params';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

export async function generateStaticParams() {
  return prefixedPageParams();
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; page: string }>;
}): Promise<Metadata> {
  const { slug: rawPrefix, page } = await params;
  const prefix = safeDecodeParam(rawPrefix);
  const basePath = getPostsBasePath();
  const matchedSeriesSlug = resolveSeriesListingPrefix(prefix);

  if (prefix === basePath && basePath !== 'posts') {
    return postsListingMetadata(DEFAULT_LOCALE, parseInt(page, 10));
  }

  if (matchedSeriesSlug) {
    return seriesMetadata({ slug: matchedSeriesSlug, locale: DEFAULT_LOCALE, prefix, page: parseInt(page, 10) });
  }

  return { title: 'Not Found' };
}

export default async function PrefixPageRoute({
  params,
}: {
  params: Promise<{ slug: string; page: string }>;
}) {
  const { slug: rawPrefix, page: pageStr } = await params;
  const prefix = safeDecodeParam(rawPrefix);
  const page = parseInt(pageStr, 10);

  if (isNaN(page) || page < 2) notFound();

  const basePath = getPostsBasePath();
  const matchedSeriesSlug = resolveSeriesListingPrefix(prefix);

  // Custom posts basePath listing
  if (prefix === basePath && basePath !== 'posts') {
    return <PostsListingBody locale={DEFAULT_LOCALE} page={page} paginationBasePath={`/${basePath}`} />;
  }

  // Series custom path listing
  if (matchedSeriesSlug) {
    return (
      <SeriesPrefixListingBody
        locale={DEFAULT_LOCALE}
        seriesSlug={matchedSeriesSlug}
        prefix={prefix}
        page={page}
      />
    );
  }

  notFound();
}
