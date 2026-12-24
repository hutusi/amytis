import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { siteConfig } from '../../site.config';
import { generateStaticParams as postParams } from '../../src/app/posts/[slug]/page';
import { generateStaticParams as postsPageParams } from '../../src/app/posts/page/[page]/page';
import sitemap from '../../src/app/sitemap';
import RenderPostPage from '../../src/components/RenderPostPage';
import { getAllPosts } from '../../src/lib/content/posts';
import { getAllSeries, getSeriesPosts } from '../../src/lib/content/series';
import type { PostData } from '../../src/lib/content/types';
import {
  computeLocalePathSets,
  localeDeepParams,
  localeHomeParams,
  localeSecondLevelParams,
  resolveLocalizedPath,
} from '../../src/lib/locale-routes';
import {
  prefixedPageParams,
  prefixedPostParams,
  resolvePrefixedPost,
  resolveSeriesParam,
  resolveTopLevelSlug,
  seriesPageParams,
  seriesSlugParams,
  topLevelSlugParams,
} from '../../src/lib/route-aliases';
import { withDraftSeries, withPosts, withSeries } from '../helpers/content';

// Whatever we advertise or link to must be a page: one the build writes, that
// opens, and that is no redirect. Checked for posts, series and static pages,
// whose addresses share one set of routes. Books have their own, and reading
// every chapter for each case is slow, so they are off here.
const { books } = siteConfig.features;
const booksEnabled = books.enabled;
beforeAll(() => { books.enabled = false; });
afterAll(() => { books.enabled = booksEnabled; });

const pathOf = (segments: string[]) => `/${segments.map((s) => decodeURIComponent(s)).join('/')}`;

/** Routes of their own, beside the dynamic ones. */
const SECTIONS = ['posts', 'series', 'notes', 'flows', 'tags', 'archive'];

/** Why a path is not a page, or null when it is one. */
async function pageCheck(): Promise<(path: string) => string | null> {
  const built = new Set([
    ...SECTIONS.map((root) => `/${root}`),
    ...(await postsPageParams()).map((p) => pathOf(['posts', 'page', p.page])),
    ...topLevelSlugParams().map((p) => pathOf([p.slug])),
    ...prefixedPageParams().map((p) => pathOf([p.slug, 'page', p.page])),
    ...prefixedPostParams().map((p) => pathOf([p.slug, p.postSlug])),
    ...(await postParams()).map((p) => pathOf(['posts', p.slug])),
    ...seriesSlugParams().map((p) => pathOf(['series', p.slug])),
    ...seriesPageParams().map((p) => pathOf(['series', p.slug, 'page', p.page])),
    ...localeHomeParams().map((p) => pathOf([p.slug])),
    ...localeSecondLevelParams().map((p) => pathOf([p.slug, p.postSlug])),
    ...localeDeepParams().map((p) => pathOf([p.slug, p.postSlug, ...p.rest])),
  ]);
  const opens = ([first, second, ...rest]: string[]) => {
    if (first === 'zh') return resolveLocalizedPath('zh', second === undefined ? [] : [second, ...rest]) !== null;
    if (rest.length > 0) return true; // later pages: listing-pages.test.ts opens them
    if (second === undefined) return SECTIONS.includes(first) || ['page', 'postsListing', 'seriesListing'].includes(resolveTopLevelSlug(first)?.kind ?? '');
    return (first === 'series' ? resolveSeriesParam(second) : resolvePrefixedPost(first, second))?.kind === 'canonical';
  };
  return (path) => {
    const segments = path.split('/').filter(Boolean).map((s) => decodeURIComponent(s));
    if (segments.length === 0) return null;
    if (segments.length > 1 && ['notes', 'flows', 'tags', 'authors'].includes(segments[0])) return null; // their own routes
    if (!built.has(`/${segments.join('/')}`)) return `${path} is not built`;
    return opens(segments) ? null : `${path} is built, but is a redirect or a 404`;
  };
}

/** The addresses in the sitemap, the language switcher and the breadcrumbs. */
function advertised(): Set<string> {
  const paths = new Set<string>();
  const add = (url: string) => paths.add(new URL(url, siteConfig.baseUrl).pathname);
  for (const entry of sitemap()) {
    add(entry.url);
    for (const url of Object.values(entry.alternates?.languages ?? {})) add(String(url));
  }
  const switcher = computeLocalePathSets('zh');
  for (const path of switcher.all) add(`/zh${path}`);
  for (const path of switcher.twinnedWithDefault) add(path);
  for (const locale of ['en', 'zh']) {
    // A trail depends on the series, so one post of each will do.
    const posts = getAllPosts(locale);
    for (const post of posts.filter((p, i) => posts.findIndex((other) => other.series === p.series) === i)) {
      const [, layout] = [RenderPostPage({ post, locale }).props.children].flat() as { props: { breadcrumbs?: { href?: string }[] } }[];
      for (const { href } of layout.props.breadcrumbs ?? []) if (href) add(href);
    }
  }
  return paths;
}

async function expectPages() {
  const problem = await pageCheck();
  const paths = [...advertised()];
  expect(paths.length).toBeGreaterThan(100);
  expect(paths.map(problem).filter((p) => p !== null)).toEqual([]);
}

/** A series with no folder, known only from a post that names it. */
function withSeriesFromPosts<T>(slug: string, locale: string, run: () => T): T {
  const post: PostData = { ...getAllPosts(locale)[0], slug: `in-${slug}`, series: slug, treePath: `posts/in-${slug}` };
  return withPosts(getAllPosts(locale), (posts) => [...posts, post], () => withSeries(slug, locale, [post], run));
}

describe('every address we advertise is a page', () => {
  test('on this site', expectPages);

  for (const locale of ['en', 'zh']) {
    test(`with a series still a draft in ${locale}`, () => withDraftSeries('markdown-showcase', locale, expectPages));

    for (const slug of ['only-in-posts', '只在文章里']) {
      test(`with a series known only from its posts in ${locale} (${slug})`, () => withSeriesFromPosts(`${slug}-${locale}`, locale, expectPages));
    }
  }

  test('with a translated series whose original has no folder', () => {
    expect(Object.hasOwn(getAllSeries('zh'), 'zh-demo-series')).toBe(true);
    return withSeriesFromPosts('zh-demo-series', 'en', expectPages);
  });

  // The settings that move posts and series to other addresses.
  const { series, posts } = siteConfig as unknown as {
    series: { autoPaths: boolean; customPaths: Record<string, string> };
    posts: { basePath: string };
  };
  // Without autoPaths, one of the two series with a first-post needs a path of its own.
  const precedence = { 'rst-toctree-precedence': 'precedence' };
  const setups: [string, () => void][] = [
    ['series at custom paths (ASCII and Unicode)', () => { series.customPaths = { 'markdown-showcase': 'showcase', 'modern-web-dev': '精选' }; }],
    ['custom paths only', () => { series.autoPaths = false; series.customPaths = { ...precedence, 'markdown-showcase': 'showcase' }; }],
    ['series posts under /posts', () => { series.autoPaths = false; series.customPaths = precedence; }],
    ['posts at another base path', () => { posts.basePath = 'articles'; }],
    ['all posts at another base path', () => { posts.basePath = '文章'; series.autoPaths = false; series.customPaths = precedence; }],
  ];
  for (const [name, setUp] of setups) {
    test(`with ${name}, also for a draft series`, async () => {
      const before = { autoPaths: series.autoPaths, customPaths: series.customPaths, basePath: posts.basePath };
      try {
        setUp();
        await expectPages();
        await withDraftSeries('markdown-showcase', 'en', expectPages);
        await withDraftSeries('markdown-showcase', 'zh', expectPages);
      } finally {
        Object.assign(series, { autoPaths: before.autoPaths, customPaths: before.customPaths });
        posts.basePath = before.basePath;
      }
    });
  }

  test('with no posts list in one language', () => {
    const excluded = siteConfig.posts.excludeFromListing;
    siteConfig.posts.excludeFromListing = ['zh-demo-series'];
    return withPosts(getAllPosts('zh'), () => [...getSeriesPosts('zh-demo-series', 'zh')], () =>
      withDraftSeries('zh-demo-series', 'zh', expectPages),
    ).finally(() => { siteConfig.posts.excludeFromListing = excluded; });
  });
});
