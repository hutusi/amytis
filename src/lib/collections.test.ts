import { describe, expect, test } from 'bun:test';
import { resolveActiveCollection, resolveSeriesScope } from './collections';
import { getPostUrl } from './urls';

const contexts = [
  { slug: 'reading-list', title: 'Reading list', posts: [] },
  { slug: 'favorites', title: 'Favorites', posts: [] },
];

describe('resolveActiveCollection', () => {
  test('selects the collection named by the param', () => {
    expect(resolveActiveCollection(contexts, 'favorites')?.title).toBe('Favorites');
  });

  test('falls back to the series context without a param or for an unknown one', () => {
    expect(resolveActiveCollection(contexts, null)).toBeNull();
    expect(resolveActiveCollection(contexts, '')).toBeNull();
    expect(resolveActiveCollection(contexts, 'not-a-member')).toBeNull();
    expect(resolveActiveCollection(undefined, 'favorites')).toBeNull();
  });
});

describe('resolveSeriesScope', () => {
  const post = (series: string, slug: string, locale = 'zh') => ({ slug, series, title: `${series}/${slug}`, date: '2026-01-01', locale });
  const series = [post('demo', 'one'), post('demo', 'two'), post('demo', '三')];
  const picks = { slug: 'picks', title: 'Picks', posts: [post('other', 'one'), series[0], series[1]] };
  const base = { seriesSlug: 'demo', seriesTitle: 'Demo', posts: series, collectionContexts: [picks], collectionParam: null, locale: 'zh' };

  test("is the post's own series by default", () => {
    const scope = resolveSeriesScope({ ...base, currentUrl: getPostUrl(series[1]) })!;
    expect(scope).toMatchObject({ slug: 'demo', title: 'Demo', isCollection: false, currentIndex: 1, prev: series[0], next: series[2], href: '/zh/series/demo' });
    expect(scope.postHref(series[2])).toBe('/zh/demo/三');
  });

  test('is the collection the param selects, and keeps it in the links', () => {
    const scope = resolveSeriesScope({ ...base, collectionParam: 'picks', currentUrl: getPostUrl(series[0]) })!;
    // Second in the collection, although another post there shares its slug.
    expect(scope).toMatchObject({ slug: 'picks', title: 'Picks', isCollection: true, currentIndex: 1, prev: picks.posts[0], next: series[1], href: '/zh/series/picks' });
    expect(scope.postHref(series[1])).toBe('/zh/demo/two?collection=picks');
  });

  test('links to the unprefixed series page in the default language', () => {
    const posts = [post('demo', 'one', 'en')];
    expect(resolveSeriesScope({ ...base, posts, locale: 'en', currentUrl: getPostUrl(posts[0]) })?.href).toBe('/series/demo');
  });

  test('has no neighbours at the ends', () => {
    expect(resolveSeriesScope({ ...base, currentUrl: getPostUrl(series[0]) })?.prev).toBeNull();
    expect(resolveSeriesScope({ ...base, currentUrl: getPostUrl(series[2]) })?.next).toBeNull();
  });

  test('a post its series leaves out is at no position, and reads on from the start', () => {
    const scope = resolveSeriesScope({ ...base, currentUrl: '/zh/demo/unlisted' })!;
    expect(scope).toMatchObject({ currentIndex: -1, prev: null, next: series[0] });
  });

  test('is null outside any series or collection', () => {
    expect(resolveSeriesScope({ collectionParam: null, currentUrl: '/posts/x', locale: 'en' })).toBeNull();
    expect(resolveSeriesScope({ ...base, posts: [], currentUrl: '/zh/demo/one' })).toBeNull();
  });
});
