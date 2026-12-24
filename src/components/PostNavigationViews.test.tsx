import { describe, expect, test } from 'bun:test';
import { renderAsync } from '@/test-utils/render';
import { PostNavigationView } from './PostNavigation';
import { PostSidebarView } from './PostSidebar';
import { SeriesListView } from './SeriesList';
import { getPostUrl } from '@/lib/urls';

// The Views render as the static-export Suspense fallbacks (outside any
// router), so they must produce the full default navigation on the server.
const seriesPosts = [
  { slug: 'part-1', title: 'Part One', date: '2026-01-01', series: 'demo' },
  { slug: 'part-2', title: 'Part Two', date: '2026-01-02', series: 'demo' },
  { slug: 'part-3', title: 'Part Three', date: '2026-01-03', series: 'demo' },
];
const collection = {
  slug: 'picks',
  title: 'Picks',
  posts: [seriesPosts[2], seriesPosts[1], seriesPosts[0]],
};

// Two series may each have an `intro`; a collection may hold both.
const intros = ['alpha', 'beta', 'gamma'].map((series, i) => ({ slug: 'intro', title: `Intro to ${series}`, date: `2026-01-0${i + 1}`, series }));
const introCollection = { slug: 'picks', title: 'Picks', posts: intros };

describe('a collection whose posts share a slug', () => {
  const current = getPostUrl(intros[1]);

  test('prev/next are the neighbours of the open post, not of the first one with its slug', async () => {
    const html = await renderAsync(
      <PostNavigationView prev={null} next={null} currentUrl={current} collectionContexts={[introCollection]} collectionParam="picks" />,
    );
    expect([...html.matchAll(/Intro to (\w+)/g)].map(m => m[1])).toEqual(['alpha', 'gamma']);
  });

  test('the mobile list counts from the open post', async () => {
    const html = await renderAsync(
      <SeriesListView seriesSlug="beta" seriesTitle="Beta" posts={[intros[1]]} currentUrl={current} collectionContexts={[introCollection]} collectionParam="picks" />,
    );
    expect(html.replace(/<!-- -->/g, '')).toMatch(/2\s*\/\s*3/);
  });

  test('the sidebar marks only the open post as current', async () => {
    const html = await renderAsync(
      <PostSidebarView seriesSlug="beta" seriesTitle="Beta" posts={[intros[1]]} currentUrl={current} headings={[]} collectionContexts={[introCollection]} collectionParam="picks" />,
    );
    const marked = [...html.matchAll(/<a\b[^>]*>/g)].map(m => m[0]).filter(a => a.includes('aria-current="page"'));
    expect(marked.length).toBe(1);
    expect(marked[0]).toContain(current);
  });
});

describe('static navigation views', () => {
  test('PostSidebarView renders the page TOC and the series list', async () => {
    const html = await renderAsync(
      <PostSidebarView
        seriesSlug="demo"
        seriesTitle="Demo Series"
        posts={seriesPosts}
        currentUrl={getPostUrl(seriesPosts[1])}
        headings={[{ id: 'intro', text: 'Intro', level: 2 }]}
        collectionParam={null}
      />,
    );
    expect(html).toContain('<aside');
    expect(html).toContain('href="#intro"');
    expect(html).toContain('Demo Series');
    expect(html).toContain('Part Three');
  });

  test('PostNavigationView renders series prev/next by default', async () => {
    const html = await renderAsync(
      <PostNavigationView prev={seriesPosts[0]} next={seriesPosts[2]} currentUrl={getPostUrl(seriesPosts[1])} collectionContexts={[collection]} collectionParam={null} />,
    );
    expect(html).toContain('Part One');
    expect(html).toContain('Part Three');
    expect(html).not.toContain('collection=picks');
  });

  test('PostNavigationView follows the collection order when the param selects one', async () => {
    const html = await renderAsync(
      <PostNavigationView prev={seriesPosts[0]} next={seriesPosts[2]} currentUrl={getPostUrl(seriesPosts[2])} collectionContexts={[collection]} collectionParam="picks" />,
    );
    // part-3 is first in the collection: no prev, next is part-2.
    expect(html).not.toContain('Part One');
    expect(html).toContain('Part Two');
    expect(html).toContain('collection=picks');
  });

  test('SeriesListView renders the series list for mobile', async () => {
    const html = await renderAsync(
      <SeriesListView seriesSlug="demo" seriesTitle="Demo Series" posts={seriesPosts} currentUrl={getPostUrl(seriesPosts[0])} collectionParam={null} />,
    );
    expect(html).toContain('data-testid="series-list"');
    expect(html).toContain('Demo Series');
  });
});
