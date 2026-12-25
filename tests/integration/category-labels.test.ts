import { describe, expect, test } from 'bun:test';
import { createElement, type ReactElement } from 'react';
import { renderAsync } from '../../src/test-utils/render';
import FeaturedStoriesSection from '../../src/components/FeaturedStoriesSection';
import PostList from '../../src/components/PostList';
import RelatedPosts from '../../src/components/RelatedPosts';
import SeriesCatalog from '../../src/components/SeriesCatalog';
import { ImmersiveReadingProvider } from '../../src/components/ImmersiveReadingProvider';
import PostLayout from '../../src/layouts/PostLayout';
import { getAllPosts } from '../../src/lib/content/posts';
import { DEFAULT_CATEGORY, type PostData } from '../../src/lib/content/types';
import { categoryLabel } from '../../src/lib/i18n';

// A post's category is shown in full, and a post without one shows neither a
// label nor the separator that would follow it.

const LONG = 'Distributed Systems Engineering';
const base = getAllPosts()[0];
const post = (category: string, slug = 'sample'): PostData => ({ ...base, slug, series: undefined, category, date: '2026-01-02' });

const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');

const SURFACES: Array<[string, (posts: PostData[], locale: string) => ReactElement]> = [
  ['the featured cards', (posts, locale) => createElement(FeaturedStoriesSection, {
    allFeatured: posts.map((p) => ({ ...p, category: categoryLabel(p.category) })), maxItems: 4, order: 'date-desc', locale,
  })],
  ['post lists', (posts, locale) => createElement(PostList, { posts, locale })],
  ['series catalogs', (posts, locale) => createElement(SeriesCatalog, { posts, locale })],
  ['related posts', (posts, locale) => createElement(RelatedPosts, { posts, locale })],
  ['the article page', (posts, locale) => createElement(ImmersiveReadingProvider, null, createElement(PostLayout, { post: posts[0], locale }))],
];

describe.each(SURFACES)('category labels on %s', (_name, surface) => {
  test.each(['en', 'zh'])('%s: a long name is shown in full', async (locale) => {
    const html = await renderAsync(surface([post(LONG), post(LONG, 'second')], locale), { locale });
    expect(html).toContain(LONG);
    // Neither cut to a width nor to one line with an ellipsis.
    const label = new RegExp(`<span class="([^"]*)">${LONG}</span>`).exec(html);
    expect(label?.[1]).toBeDefined();
    expect(label?.[1]).not.toMatch(/\btruncate\b|\bmax-w-|\bline-clamp/);
  });

  test.each(['en', 'zh'])('%s: no category, no label and no stray separator', async (locale) => {
    for (const none of [DEFAULT_CATEGORY, '', ' ']) {
      const html = await renderAsync(surface([post(none), post(none, 'second')], locale), { locale });
      expect(html).not.toContain('Uncategorized');
      expect(html).not.toContain('未分类');
      // A row that starts or ends with a separator, or has two in a row.
      expect(text(html)).not.toMatch(/2026-01-02\|[·•]\|(?!\s*\d)/);
      expect(text(html)).not.toMatch(/[·•]\|[·•]/);
      expect(html).not.toMatch(/<div[^>]*text-xs font-(?:mono|sans)[^>]*><span[^>]*>(?:·|•)?<\/span>/);
    }
  });
});

test('a separator that phones hide never stands alone there', async () => {
  // Reading time is hidden on phones, and so must be the dot after it: with
  // no category, a visible dot would open the row.
  for (const surface of SURFACES.slice(0, 2)) {
    const html = await renderAsync(surface[1]([post(''), post('', 'second')], 'en'));
    const rows = [...html.matchAll(/<div class="[^"]*text-xs font-mono text-muted[^"]*">(.*?)<\/div>/g)].map((m) => m[1]);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const onPhones = row.replace(/<span class="[^"]*\bhidden\b[^"]*">.*?<\/span>/g, '').replace(/<[^>]+>/g, '');
      expect(onPhones).toBe('2026-01-02');
    }
  }
});
