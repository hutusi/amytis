import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import {
  topLevelSlugParams,
  prefixedPostParams,
  prefixedPageParams,
  seriesSlugParams,
  seriesPageParams,
  resolveTopLevelSlug,
  resolvePrefixedPost,
  resolveSeriesParam,
  resolveSeriesListingPrefix,
  findSeriesByRedirectFrom,
  collectSingleSegmentAliases,
  collectSeriesAliases,
} from '../../src/lib/route-aliases';
import { parseMarkdownFileForTests, parseRstFileForTests } from '../../src/lib/content/parse';
import { getAllPages, getAllPosts } from '../../src/lib/content/posts';
import { getAllSeries, getCollectionPosts, getSeriesData, getSeriesPosts } from '../../src/lib/content/series';
import { localeSecondLevelParams } from '../../src/lib/locale-routes';
import type { PostData } from '../../src/lib/content/types';
import PostPage, { generateStaticParams as postParams } from '../../src/app/posts/[slug]/page';
import RedirectPage from '../../src/components/RedirectPage';
import { withDraftSeries, withPosts } from '../helpers/content';

// Real-content fixtures this suite relies on (see content/):
// - post "the-art-of-algorithms" with redirectFrom
//   "/this-is-a-test-redirect-for-the-art-of-algorithms" (1-segment) and
//   "/this/is-a-test-redirect-for-the-art-of-algorithms" (2-segment)
// - series "markdown-showcase" with redirectFrom "/series/markdown-showcase-old"
// - Unicode post "中文测试文章" in markdown-showcase
//   (redirectFrom "/posts/中文测试文章", skipped because basePath is "posts")
//
// Unicode SERIES assertions derive the slug from whatever non-ASCII series
// exists in the content tree — local working trees may carry untracked
// (gitignored) series that CI doesn't have, so a hardcoded literal would
// pass locally and fail in CI.
const unicodeSeriesSlug = Object.keys(getAllSeries()).find(s => /[^\x00-\x7F]/.test(s));

describe('Integration: route aliases', () => {
  describe('generateStaticParams providers', () => {
    test('topLevelSlugParams covers static pages, auto-path series, and 1-segment aliases', () => {
      const slugs = topLevelSlugParams().map(p => p.slug);

      for (const page of getAllPages()) {
        expect(slugs).toContain(page.slug);
      }
      // autoPaths is enabled in site.config — every series gets a listing
      for (const seriesSlug of Object.keys(getAllSeries())) {
        expect(slugs).toContain(seriesSlug);
      }
      expect(slugs).toContain('this-is-a-test-redirect-for-the-art-of-algorithms');
    });

    test('prefixedPostParams emits auto-path post params, 2-segment aliases, and skips /posts/* aliases', () => {
      const params = prefixedPostParams();
      const keys = new Set(params.map(p => `${p.slug}/${p.postSlug}`));

      // Auto-path series post
      expect(keys.has('markdown-showcase/syntax-highlighting')).toBe(true);
      // 2-segment redirectFrom
      expect(keys.has('this/is-a-test-redirect-for-the-art-of-algorithms')).toBe(true);
      // /posts/中文测试文章 is a /posts alias with basePath 'posts' → handled by
      // posts/[slug], must NOT appear here
      expect(keys.has('posts/中文测试文章')).toBe(false);
      // Unicode series post present in raw form
      expect(keys.has('markdown-showcase/中文测试文章')).toBe(true);
    });

    test('published posts of a draft series keep their pages', () => {
      const posts = getSeriesPosts('digital-garden');
      expect(posts.length).toBeGreaterThan(0);
      withDraftSeries('digital-garden', 'en', () => {
        expect(topLevelSlugParams().map(p => p.slug)).not.toContain('digital-garden');
        const params = prefixedPostParams();
        for (const { slug } of posts) expect(params).toContainEqual({ slug: 'digital-garden', postSlug: slug });
      });
    });

    test('prefixedPostParams adds encoded variants outside production only', () => {
      const keys = new Set(prefixedPostParams().map(p => `${p.slug}/${p.postSlug}`));
      // NODE_ENV is 'test' here → dev-encoding variants are present
      expect(keys.has(`markdown-showcase/${encodeURIComponent('中文测试文章')}`)).toBe(true);
    });

    test('seriesSlugParams includes canonical slugs, aliases, and encoded Unicode variants', () => {
      const slugs = new Set(seriesSlugParams().map(p => p.slug));
      expect(slugs.has('markdown-showcase')).toBe(true);
      expect(slugs.has('markdown-showcase-old')).toBe(true);
      if (unicodeSeriesSlug) {
        expect(slugs.has(unicodeSeriesSlug)).toBe(true);
        expect(slugs.has(encodeURIComponent(unicodeSeriesSlug))).toBe(true);
      }
    });

    test('pagination providers return the placeholder sentinel or real params, never []', () => {
      expect(prefixedPageParams().length).toBeGreaterThan(0);
      expect(seriesPageParams().length).toBeGreaterThan(0);
    });
  });

  describe('collision throws (strict build)', () => {
    test('a 1-segment alias colliding with a reserved slug throws', () => {
      const posts = [{ slug: 'p1', redirectFrom: ['/about'] }];
      expect(() => collectSingleSegmentAliases(posts, new Set(['about']))).toThrow(
        /redirectFrom "\/about" in post "p1" conflicts/
      );
    });

    test('the same alias claimed by two posts throws', () => {
      const posts = [
        { slug: 'p1', redirectFrom: ['/old-name'] },
        { slug: 'p2', redirectFrom: ['/old-name'] },
      ];
      expect(() => collectSingleSegmentAliases(posts, new Set())).toThrow(
        /redirectFrom "\/old-name" in post "p2" conflicts/
      );
    });

    test('an alias equal to the post canonical path is skipped, not registered', () => {
      const posts = [{ slug: 'p1', redirectFrom: ['/posts/p1'] }];
      expect(collectSingleSegmentAliases(posts, new Set())).toEqual([]);
    });

    const en = { locale: 'en', totalPages: 1 };
    const zh = { locale: 'zh', totalPages: 1 };

    test('a series alias claimed by two series throws', () => {
      expect(() => collectSeriesAliases([
        { ...en, slug: 's1', redirectFrom: ['/series/old'] },
        { ...en, slug: 's2', redirectFrom: ['/series/old'] },
      ])).toThrow(/claimed by both "s1" and "s2"/);
    });

    test('a series alias that is the address of another series throws, its translation included', () => {
      expect(() => collectSeriesAliases([
        { ...en, slug: 's1', redirectFrom: ['/series/s2'] },
        { ...en, slug: 's2', redirectFrom: [] },
      ])).toThrow(/for "s1" \(en\) conflicts with an existing series/);
      expect(() => collectSeriesAliases([
        { ...en, slug: 's1', redirectFrom: [] },
        { ...zh, slug: 's1', redirectFrom: ['/series/s1'] },
      ])).toThrow(/for "s1" \(zh\) conflicts with an existing series/);
    });

    test('a series\' own address is no alias; one it moved from is, with its page count', () => {
      expect([...collectSeriesAliases([
        { ...en, slug: 's1', redirectFrom: ['/series/s1', '/series/old'] },
        // Moved from the default tree under the same slug, and twins that kept the same line.
        { ...zh, slug: 'moved', totalPages: 3, redirectFrom: ['/series/moved'] },
        { ...zh, slug: 's1', totalPages: 2, redirectFrom: ['/series/old'] },
      ])]).toEqual([['old', 1], ['moved', 3]]);
    });
  });

  describe('a draft series still claims its prefix', () => {
    // Its published posts are served under it, and in production the series
    // itself is missing from getAllSeries.
    const postIn = (series: string, locale: string) =>
      ({ ...getAllPosts(locale)[0], slug: 'in-a-draft-series', series }) as PostData;

    test('named like a locale, it throws instead of building pages the locale tree hides', () => {
      withPosts(getAllPosts(), posts => [...posts, postIn('zh', 'en')], () => {
        expect(() => prefixedPostParams()).toThrow(/Series slug "zh" conflicts with the configured locale prefix/);
      });
    });

    test('named like a static page or a section, in either tree', () => {
      withPosts(getAllPosts(), posts => [...posts, postIn('about', 'en')], () => {
        expect(() => prefixedPostParams()).toThrow(/Series slug "about" conflicts/);
      });
      withPosts(getAllPosts('zh'), posts => [...posts, postIn('books', 'zh')], () => {
        expect(() => localeSecondLevelParams()).toThrow(/Series slug "books" conflicts/);
      });
    });
  });

  describe('resolveTopLevelSlug', () => {
    test('static pages resolve as pages and beat aliases', () => {
      const resolution = resolveTopLevelSlug('about');
      expect(resolution?.kind).toBe('page');
    });

    test('auto-path series slugs resolve as series listings (ASCII and Unicode)', () => {
      expect(resolveTopLevelSlug('markdown-showcase')).toMatchObject({
        kind: 'seriesListing',
        seriesSlug: 'markdown-showcase',
        prefix: 'markdown-showcase',
      });
      if (unicodeSeriesSlug) {
        expect(resolveTopLevelSlug(unicodeSeriesSlug)).toMatchObject({
          kind: 'seriesListing',
          seriesSlug: unicodeSeriesSlug,
        });
        // Percent-encoded form decodes to the same listing
        expect(resolveTopLevelSlug(encodeURIComponent(unicodeSeriesSlug))).toMatchObject({
          kind: 'seriesListing',
          seriesSlug: unicodeSeriesSlug,
        });
      }
    });

    test('1-segment redirectFrom resolves as a redirect to the canonical post URL', () => {
      const resolution = resolveTopLevelSlug('this-is-a-test-redirect-for-the-art-of-algorithms');
      expect(resolution).toMatchObject({ kind: 'redirect' });
      if (resolution?.kind === 'redirect') {
        expect(resolution.to).toBe('/posts/the-art-of-algorithms');
      }
    });

    test('unknown slugs resolve to null', () => {
      expect(resolveTopLevelSlug('definitely-not-a-real-top-level-slug')).toBeNull();
    });

    test('malformed percent-encoding does not throw', () => {
      expect(() => resolveTopLevelSlug('%E0%A4%A')).not.toThrow();
    });
  });

  describe('resolvePrefixedPost', () => {
    test('canonical series post resolves as canonical (ASCII and Unicode)', () => {
      expect(resolvePrefixedPost('markdown-showcase', 'syntax-highlighting')).toMatchObject({
        kind: 'canonical',
        post: { slug: 'syntax-highlighting' },
      });
      expect(resolvePrefixedPost('markdown-showcase', '中文测试文章')).toMatchObject({
        kind: 'canonical',
      });
      // Encoded postSlug (what the dev server delivers for Unicode URLs)
      expect(resolvePrefixedPost('markdown-showcase', encodeURIComponent('中文测试文章'))).toMatchObject({
        kind: 'canonical',
      });
    });

    test('2-segment legacy alias resolves as redirect to the canonical URL', () => {
      const resolution = resolvePrefixedPost('this', 'is-a-test-redirect-for-the-art-of-algorithms');
      expect(resolution).toMatchObject({ kind: 'redirect' });
      if (resolution?.kind === 'redirect') {
        expect(resolution.to).toBe('/posts/the-art-of-algorithms');
      }
    });

    test('a known post under an unknown prefix resolves to null (404)', () => {
      expect(resolvePrefixedPost('not-a-prefix', 'syntax-highlighting')).toBeNull();
    });

    test('an unknown post resolves to null', () => {
      expect(resolvePrefixedPost('markdown-showcase', 'no-such-post')).toBeNull();
    });

    test('duplicate slug across series resolves within the requested series', () => {
      // `first-post`/`second-post` exist in both rst-toctree and
      // rst-toctree-precedence. A global bare-slug lookup would send one
      // series' child to the other; the prefix must scope the lookup.
      for (const slug of ['first-post', 'second-post']) {
        for (const series of ['rst-toctree', 'rst-toctree-precedence']) {
          expect(resolvePrefixedPost(series, slug)).toMatchObject({
            kind: 'canonical',
            post: { slug, series },
          });
        }
      }
    });

    // first-post exists in rst-toctree and in rst-toctree-precedence, and a
    // lookup by slug alone finds the second.
    const inToctree = () => getAllPosts().find(p => p.series === 'rst-toctree' && p.slug === 'first-post')!;
    const inPrecedence = () => getAllPosts().find(p => p.series === 'rst-toctree-precedence' && p.slug === 'first-post')!;

    test('a post its series leaves out of a manual order has its own page', () => {
      for (const post of [inToctree(), inPrecedence()]) {
        withPosts(getSeriesPosts(post.series!), posts => posts.filter(p => p !== post), () => {
          expect(resolvePrefixedPost(post.series!, 'first-post')).toMatchObject({ kind: 'canonical', post: { series: post.series } });
        });
      }
    });

    test('a collection redirects to the post it lists', () => {
      for (const post of [inToctree(), inPrecedence()]) {
        withPosts(getCollectionPosts('modern-web-dev'), () => [post], () => {
          expect(resolvePrefixedPost('modern-web-dev', 'first-post')).toMatchObject({ kind: 'redirect', to: `/${post.series}/first-post` });
        });
      }
    });

    test('of two posts with one slug, a collection redirects to the one it lists first', () => {
      for (const listed of [[inToctree(), inPrecedence()], [inPrecedence(), inToctree()]]) {
        withPosts(getCollectionPosts('modern-web-dev'), () => listed, () => {
          expect(resolvePrefixedPost('modern-web-dev', 'first-post')).toMatchObject({ kind: 'redirect', to: `/${listed[0].series}/first-post` });
        });
      }
    });

    test('redirectFrom leads to the post that declares it', () => {
      for (const post of [inToctree(), inPrecedence()]) {
        const moved = { ...post, redirectFrom: ['/old-place/first-post'] };
        withPosts(getAllPosts(), posts => posts.map(p => (p === post ? moved : p)), () => {
          expect(prefixedPostParams()).toContainEqual({ slug: 'old-place', postSlug: 'first-post' });
          expect(resolvePrefixedPost('old-place', 'first-post')).toMatchObject({ kind: 'redirect', to: `/${post.series}/first-post` });
        });
      }
    });

    test('/posts/<slug> opens the standalone post when a series has one of that slug (ASCII and Unicode)', async () => {
      for (const slug of ['syntax-highlighting', '中文测试文章']) {
        const inSeries = getAllPosts().find(p => p.slug === slug)!;
        const standalone: PostData = { ...inSeries, series: undefined, title: 'Standalone' };
        await withPosts(getAllPosts(), posts => [...posts, standalone], async () => {
          for (const param of [slug, encodeURIComponent(slug)]) {
            const page = await PostPage({ params: Promise.resolve({ slug: param }) });
            expect(page.props).toMatchObject({ post: { title: 'Standalone' } });
          }
          expect(resolvePrefixedPost(inSeries.series!, slug)).toMatchObject({ kind: 'canonical', post: { series: inSeries.series } });
        });
      }
    });
  });

  describe('redirectFrom works however the path is written', () => {
    /** A post, or a series index, with these redirectFrom lines in its file. */
    function parsed(redirectFrom: string[], format: 'md' | 'rst' = 'md'): PostData {
      const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'amytis-alias-')), `moved.${format}`);
      try {
        fs.writeFileSync(file, format === 'md'
          ? ['---', 'title: Moved', 'date: 2026-01-01', 'redirectFrom:', ...redirectFrom.map(from => `  - "${from}"`), '---', '', 'Text'].join('\n')
          : ['Moved', '=====', '', ':date: 2026-01-01', `:redirectFrom: ${redirectFrom.join(', ')}`, '', 'Text', ''].join('\n'));
        return format === 'md' ? parseMarkdownFileForTests(file, 'moved') : parseRstFileForTests(file, 'moved');
      } finally {
        fs.rmSync(path.dirname(file), { recursive: true, force: true });
      }
    }
    const forms = (at: string) => [at, `${at}/`, at.slice(1), `${encodeURI(at)}/`];
    const to = '/posts/moved';

    for (const format of ['md', 'rst'] as const) {
      test(`a post's old address (${format}, ASCII and Unicode)`, async () => {
        for (const name of ['old-name', '旧名']) {
          for (const from of forms(`/digital-garden/${name}`)) {
            withPosts(getAllPosts(), posts => [...posts, parsed([from], format)], () => {
              expect(prefixedPostParams()).toContainEqual({ slug: 'digital-garden', postSlug: name });
              expect(resolvePrefixedPost('digital-garden', name)).toMatchObject({ kind: 'redirect', to });
            });
          }
          for (const from of forms(`/${name}`)) {
            withPosts(getAllPosts(), posts => [...posts, parsed([from], format)], () => {
              expect(topLevelSlugParams()).toContainEqual({ slug: name });
              expect(resolveTopLevelSlug(name)).toMatchObject({ kind: 'redirect', to });
            });
          }
          for (const from of forms(`/posts/${name}`)) {
            await withPosts(getAllPosts(), posts => [...posts, parsed([from], format)], async () => {
              expect(await postParams()).toContainEqual({ slug: name });
              const page = await PostPage({ params: Promise.resolve({ slug: name }) });
              expect(page).toMatchObject({ type: RedirectPage, props: { to } });
            });
          }
        }
      });
    }

    test('a series\' old address', () => {
      const data = getSeriesData('digital-garden')!;
      const before = data.redirectFrom;
      try {
        forms('/series/old').forEach((from, i) => {
          const name = `old-${i}`; // lookups are memoized by path
          data.redirectFrom = parsed([from.replace('old', name)]).redirectFrom;
          expect(seriesSlugParams()).toContainEqual({ slug: name });
          expect(resolveSeriesParam(name)).toMatchObject({ kind: 'alias', canonicalSlug: 'digital-garden' });
        });
      } finally {
        data.redirectFrom = before;
      }
    });

    test('the same address twice counts once, and its own URL is no alias', () => {
      expect(parsed(['/old', '/old/', 'old']).redirectFrom).toEqual(['/old']);
      withPosts(getAllPosts(), posts => [...posts, parsed(['/old', '/old/', '/posts/moved/'])], () => {
        expect(topLevelSlugParams().filter(p => p.slug === 'old')).toHaveLength(1);
      });
    });
  });

  describe('resolveSeriesParam', () => {
    test('canonical series slug resolves as canonical', () => {
      expect(resolveSeriesParam('markdown-showcase')).toEqual({
        kind: 'canonical',
        slug: 'markdown-showcase',
      });
    });

    test('a series opens at its own address, whatever claims it', async () => {
      for (const [slug, claimedBy, from] of [
        ['ai-nexus-weekly', 'ai-nexus-weekly', '/series/ai-nexus-weekly'],
        ['nextjs-deep-dive', 'digital-garden', '/series/nextjs-deep-dive'],
      ]) {
        const data = getSeriesData(claimedBy)!;
        const before = data.redirectFrom;
        data.redirectFrom = [from];
        try {
          expect(resolveSeriesParam(slug)).toEqual({ kind: 'canonical', slug });
          if (slug === claimedBy) expect(seriesSlugParams().filter(p => p.slug === slug)).toHaveLength(1);
          else expect(() => seriesSlugParams()).toThrow(/conflicts with an existing series/);
        } finally {
          data.redirectFrom = before;
        }
      }
    });

    test('redirectFrom alias resolves to the canonical series', () => {
      const resolution = resolveSeriesParam('markdown-showcase-old');
      expect(resolution.kind).toBe('alias');
      if (resolution.kind === 'alias') {
        expect(resolution.canonicalSlug).toBe('markdown-showcase');
        expect(resolution.data.title.length).toBeGreaterThan(0);
      }
    });

    test('encoded Unicode params decode before resolution', () => {
      // Use the tracked Unicode POST slug — decoding behavior is what's under
      // test, so any non-ASCII param works and this one exists in CI.
      expect(resolveSeriesParam(encodeURIComponent('中文测试文章'))).toEqual({
        kind: 'canonical',
        slug: '中文测试文章',
      });
      if (unicodeSeriesSlug) {
        expect(resolveSeriesParam(encodeURIComponent(unicodeSeriesSlug))).toEqual({
          kind: 'canonical',
          slug: unicodeSeriesSlug,
        });
      }
    });
  });

  describe('shared lookups', () => {
    test('resolveSeriesListingPrefix maps auto-path prefixes and rejects unknowns', () => {
      expect(resolveSeriesListingPrefix('markdown-showcase')).toBe('markdown-showcase');
      expect(resolveSeriesListingPrefix('not-a-series')).toBeUndefined();
    });

    test('findSeriesByRedirectFrom normalizes and matches declared aliases', () => {
      expect(findSeriesByRedirectFrom('/series/markdown-showcase-old')?.slug).toBe('markdown-showcase');
      expect(findSeriesByRedirectFrom('series/markdown-showcase-old')?.slug).toBe('markdown-showcase');
      expect(findSeriesByRedirectFrom('/series/never-existed')).toBeNull();
      expect(findSeriesByRedirectFrom('')).toBeNull();
    });
  });
});
