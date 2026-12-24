import { afterEach, describe, expect, mock, test } from 'bun:test';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import PrefixPageRoute, { generateMetadata as prefixPageMetadata } from '../../src/app/[slug]/page/[page]/page';
import * as seriesPageRoute from '../../src/app/series/[slug]/page/[page]/page';
import SeriesCatalog from '../../src/components/SeriesCatalog';
import SeriesListing from '../../src/components/page-bodies/SeriesListing';
import SeriesLandingBody from '../../src/components/page-bodies/SeriesLandingBody';
import SeriesPrefixListingBody from '../../src/components/page-bodies/SeriesPrefixListingBody';
import { getSeriesData } from '../../src/lib/content/series';
import { localeDeepParams, resolveLocalizedPath } from '../../src/lib/locale-routes';
import { prefixedPageParams, seriesListingPrefixes, seriesPageParams } from '../../src/lib/route-aliases';
import { siteConfig } from '../../site.config';

// Relies on the tracked series ai-nexus-weekly (12 posts, so 3 pages) and
// modern-web-dev (a collection of 6 posts from elsewhere, so 2 pages).

const p = <T,>(params: T) => ({ params: Promise.resolve(params) });

/** The props of the first element of a type in a rendered tree. */
function find(node: ReactNode, type: unknown): Record<string, unknown> | null {
  if (Array.isArray(node)) {
    for (const child of node) { const hit = find(child, type); if (hit) return hit; }
    return null;
  }
  if (!isValidElement<{ children?: ReactNode }>(node)) return null;
  if (node.type === type) return node.props;
  return find(node.type === SeriesListing ? SeriesListing(node.props as never) : node.props.children, type);
}

const catalog = (tree: ReactElement) => find(tree, SeriesCatalog) as { posts: { slug: string }[]; totalPosts: number; collectionSlug?: string };

describe('every generated listing page has something to list', () => {
  test('series at their own prefix', () => {
    const seriesOf = new Map(seriesListingPrefixes('en').map(({ prefix, seriesSlug }) => [prefix, seriesSlug]));
    const params = prefixedPageParams().map(({ slug, page }) => ({ prefix: decodeURIComponent(slug), page: Number(page) }));
    expect(params.some(({ prefix }) => prefix === 'modern-web-dev')).toBe(true);
    for (const { prefix, page } of params) {
      const tree = SeriesPrefixListingBody({ locale: 'en', seriesSlug: seriesOf.get(prefix)!, prefix, page });
      expect(catalog(tree).posts.length).toBeGreaterThan(0);
    }
  });

  test('translated series, at both addresses', () => {
    const pages = localeDeepParams()
      .map(({ slug, postSlug, rest }) => resolveLocalizedPath(slug, [postSlug, ...rest]))
      .filter((r) => r?.kind === 'seriesPage' || r?.kind === 'seriesPrefixListing');
    expect(pages.length).toBeGreaterThan(0);
    for (const r of pages) {
      const tree = r!.kind === 'seriesPage' ? SeriesLandingBody(r as never) : SeriesPrefixListingBody(r as never);
      expect(catalog(tree).posts.length).toBeGreaterThan(0);
    }
  });
});

test('a collection lists the same posts at its prefix as under /series', () => {
  const atPrefix = catalog(SeriesPrefixListingBody({ locale: 'en', seriesSlug: 'modern-web-dev', prefix: 'modern-web-dev', page: 1 }));
  const underSeries = catalog(SeriesLandingBody({ locale: 'en', seriesSlug: 'modern-web-dev', page: 1 }));
  expect(getSeriesData('modern-web-dev')?.type).toBe('collection');
  expect(atPrefix.totalPosts).toBe(6);
  expect(atPrefix.posts.map((post) => post.slug)).toEqual(underSeries.posts.map((post) => post.slug));
  // Keeps the collection's own previous/next links on the posts it opens.
  expect(atPrefix.collectionSlug).toBe('modern-web-dev');
});

describe('later pages of a prefix listing', () => {
  const { customPaths } = siteConfig.series;
  afterEach(() => { siteConfig.series.customPaths = customPaths; });

  // Next hands over the segment as it stands in the URL, so percent-encoded.
  for (const prefix of ['weeklies', '周刊']) {
    test(`open at /${prefix}/page/2`, async () => {
      siteConfig.series.customPaths = { 'ai-nexus-weekly': prefix };
      expect(prefixedPageParams()).toContainEqual({ slug: prefix, page: '2' });
      const params = { slug: encodeURIComponent(prefix), page: '2' };
      expect(String((await prefixPageMetadata(p(params))).title)).toContain('Page 2 of 3');
      const body = find(await PrefixPageRoute(p(params)), SeriesPrefixListingBody);
      expect(body).toMatchObject({ seriesSlug: 'ai-nexus-weekly', prefix, page: 2 });
    });
  }
});

describe('with the series feature off', () => {
  test('no later series page is generated or served', async () => {
    const features = await import('@/lib/features');
    const real = { ...features };
    expect(seriesPageParams().length).toBeGreaterThan(1);
    mock.module('@/lib/features', () => ({ ...real, isFeatureEnabled: (f: string) => f !== 'series' }));
    try {
      expect(await seriesPageRoute.generateStaticParams()).toEqual([{ slug: '_', page: '2' }]);
      for (const slug of ['ai-nexus-weekly', encodeURIComponent('中文系列')]) {
        await expect(seriesPageRoute.default(p({ slug, page: '2' }))).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
      }
    } finally {
      mock.module('@/lib/features', () => real);
    }
  });
});
