import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { imageSize } from 'image-size';
import type { Metadata } from 'next';
import type { ReactElement, ReactNode } from 'react';
import { generateMetadata as postsSlugMetadata } from '../../src/app/posts/[slug]/page';
import { generateMetadata as secondLevelMetadata } from '../../src/app/[slug]/[postSlug]/page';
import { generateMetadata as deepMetadata } from '../../src/app/[slug]/[postSlug]/[...rest]/page';
import { generateMetadata as noteMetadata } from '../../src/app/notes/[slug]/page';
import { generateMetadata as chapterMetadata } from '../../src/app/books/[slug]/[...chapter]/page';
import { generateMetadata as bookMetadata } from '../../src/app/books/[slug]/page';
import { generateMetadata as seriesMetadata } from '../../src/app/series/[slug]/page';
import BookLandingBody from '../../src/components/page-bodies/BookLandingBody';
import RenderPostPage from '../../src/components/RenderPostPage';
import BookChapterBody from '../../src/components/page-bodies/BookChapterBody';
import { getPostBySlug } from '../../src/lib/content/posts';
import { buildArticleMetadata, siteOpenGraph } from '../../src/lib/metadata';
import { getCoverShareImage } from '../../src/lib/og-images';
import { siteConfig } from '../../site.config';

const SITE = siteConfig.baseUrl.replace(/\/+$/, '');
const CDN = 'https://cdn.example.org/images';
const SITE_OG_IMAGE = siteConfig.ogImage;

afterEach(() => {
  siteConfig.generateOgImages = true;
  siteConfig.images.cdnBaseUrl = '';
  siteConfig.ogImage = SITE_OG_IMAGE;
});

function shareImages(md: Metadata) {
  const og = md.openGraph?.images;
  const ogUrl = Array.isArray(og) ? (og[0] as { url: string } | undefined)?.url : undefined;
  const twitter = md.twitter as { card?: string; images?: string[] } | undefined;
  return { og: ogUrl, card: twitter?.card, twitter: twitter?.images?.[0] };
}

/** og:image:width and og:image:height as the page declares them. */
function ogSize(md: Metadata) {
  const og = md.openGraph?.images;
  const first = Array.isArray(og) ? (og[0] as { width?: number; height?: number } | undefined) : undefined;
  return { width: first?.width, height: first?.height };
}

/** A public/ image's real size, read here rather than through the code under test. */
function sizeOfPublic(sitePath: string) {
  const { width, height } = imageSize(fs.readFileSync(path.join('public', sitePath)));
  return { width, height };
}

/** The JSON-LD graph a page body emits, found in its element tree without rendering it. */
function jsonLdOf(node: ReactNode): { '@graph': Array<{ image?: { url: string } }> } {
  const elements = (Array.isArray(node) ? node : [node]) as ReactElement<{
    children?: ReactNode;
    dangerouslySetInnerHTML?: { __html: string };
  }>[];
  for (const el of elements) {
    if (!el || typeof el !== 'object') continue;
    if (el.type === 'script') return JSON.parse(el.props.dangerouslySetInnerHTML!.__html);
    if (el.props?.children) {
      try {
        return jsonLdOf(el.props.children);
      } catch {
        // keep looking among siblings
      }
    }
  }
  throw new Error('no JSON-LD script');
}

const post = (slug: string) => postsSlugMetadata({ params: Promise.resolve({ slug }) });

describe('og:image for posts', () => {
  test('a coverless post shares its generated card in og and twitter', async () => {
    const url = `${SITE}/og/posts/code-block-features-showcase.png`;
    expect(shareImages(await post('code-block-features-showcase'))).toEqual({ og: url, card: 'summary_large_image', twitter: url });
  });

  test('a post with a cover keeps sharing the cover', async () => {
    expect(shareImages(await post('understanding-react-hooks')).og).toBe(`${SITE}/images/antelope-canyon.jpg`);
  });

  test('a series post on its autoPaths URL, with a Unicode slug', async () => {
    const md = await secondLevelMetadata({ params: Promise.resolve({ slug: 'markdown-showcase', postSlug: '中文测试文章' }) });
    expect(shareImages(md).og).toBe(`${SITE}/og/markdown-showcase/${encodeURIComponent('中文测试文章')}.png`);
  });

  test('a locale-tree post shares its own /og/zh/ card', async () => {
    const md = await deepMetadata({ params: Promise.resolve({ slug: 'zh', postSlug: 'posts', rest: ['zh-original-demo'] }) });
    expect(shareImages(md).og).toBe(`${SITE}/og/zh/posts/zh-original-demo.png`);
  });

  test('with generateOgImages off, a coverless post falls back to the site image', async () => {
    siteConfig.generateOgImages = false;
    expect(shareImages(await post('code-block-features-showcase')).og).toBe(`${SITE}${siteConfig.ogImage}`);
  });

  test('the post JSON-LD image matches og:image', () => {
    const page = RenderPostPage({ post: getPostBySlug('code-block-features-showcase')!, locale: 'en' });
    expect(jsonLdOf(page)['@graph'][0].image?.url).toBe(`${SITE}/og/posts/code-block-features-showcase.png`);
  });
});

describe('og:image for notes', () => {
  test('a note gains a card and a large twitter card', async () => {
    const url = `${SITE}/og/notes/tailwind-v4.png`;
    expect(shareImages(await noteMetadata({ params: Promise.resolve({ slug: 'tailwind-v4' }) }))).toEqual({
      og: url,
      card: 'summary_large_image',
      twitter: url,
    });
  });

  test('with generateOgImages off, a note shares no image and no twitter card, as before', async () => {
    siteConfig.generateOgImages = false;
    const md = await noteMetadata({ params: Promise.resolve({ slug: 'tailwind-v4' }) });
    expect(md.openGraph?.images).toBeUndefined();
    expect(md.twitter).toBeUndefined();
  });
});

describe('og:image for book chapters', () => {
  test("a chapter of a book with only a text: cover shares the chapter's card", async () => {
    const md = await chapterMetadata({ params: Promise.resolve({ slug: 'notes-on-thinking', chapter: ['mental-models'] }) });
    const url = `${SITE}/og/books/notes-on-thinking/mental-models.png`;
    expect(shareImages(md)).toEqual({ og: url, card: 'summary_large_image', twitter: url });
  });

  test("a chapter of a book with a cover shares the book's cover", async () => {
    const md = await chapterMetadata({ params: Promise.resolve({ slug: 'sample-book', chapter: ['setup'] }) });
    expect(shareImages(md)).toMatchObject({ og: `${SITE}/images/flowers.jpg`, card: 'summary_large_image' });
  });

  test('the chapter JSON-LD carries the same image', () => {
    const body = BookChapterBody({ locale: 'en', bookSlug: 'notes-on-thinking', chapterId: 'mental-models' });
    expect(jsonLdOf(body)['@graph'][0].image?.url).toBe(`${SITE}/og/books/notes-on-thinking/mental-models.png`);
  });
});

// With images.cdnBaseUrl set, the page renders its cover from the CDN, so the
// share tags must point there too: the site may not hold the file at all, and
// a share image that 404s leaves social previews with no picture.
describe('og:image with images.cdnBaseUrl', () => {
  test('a post shares its cover from the CDN in og, twitter and JSON-LD', async () => {
    siteConfig.images.cdnBaseUrl = CDN;
    const url = `${CDN}/images/antelope-canyon.jpg`;
    expect(shareImages(await post('understanding-react-hooks'))).toEqual({ og: url, card: 'summary_large_image', twitter: url });
    const page = RenderPostPage({ post: getPostBySlug('understanding-react-hooks')!, locale: 'en' });
    expect(jsonLdOf(page)['@graph'][0].image?.url).toBe(url);
  });

  test('a coverless post still shares its generated card from the site', async () => {
    siteConfig.images.cdnBaseUrl = CDN;
    expect(shareImages(await post('code-block-features-showcase')).og).toBe(`${SITE}/og/posts/code-block-features-showcase.png`);
  });

  test('the site default image stays on the site', async () => {
    siteConfig.images.cdnBaseUrl = CDN;
    siteConfig.generateOgImages = false;
    expect(shareImages(await post('code-block-features-showcase')).og).toBe(`${SITE}${siteConfig.ogImage}`);
  });

  test("a chapter shares its book's cover from the CDN", async () => {
    siteConfig.images.cdnBaseUrl = CDN;
    const md = await chapterMetadata({ params: Promise.resolve({ slug: 'sample-book', chapter: ['setup'] }) });
    expect(shareImages(md).og).toBe(`${CDN}/images/flowers.jpg`);
  });

  test('a book landing page shares its cover from the CDN, JSON-LD included', async () => {
    siteConfig.images.cdnBaseUrl = CDN;
    const md = await bookMetadata({ params: Promise.resolve({ slug: 'sample-book' }) });
    expect(shareImages(md)).toMatchObject({ og: `${CDN}/images/flowers.jpg`, card: 'summary_large_image' });
    const body = BookLandingBody({ locale: 'en', bookSlug: 'sample-book' });
    expect(jsonLdOf(body)['@graph'][0].image?.url).toBe(`${CDN}/images/flowers.jpg`);
  });

  test('a series landing page shares its cover from the CDN', async () => {
    siteConfig.images.cdnBaseUrl = CDN;
    const md = await seriesMetadata({ params: Promise.resolve({ slug: 'nextjs-deep-dive' }) });
    expect(shareImages(md)).toMatchObject({ og: `${CDN}/images/cappadocia.jpg`, card: 'summary_large_image' });
  });
});

// Facebook and LinkedIn lay out the preview from og:image:width/height, so a
// share image declares its real size, or none when the build can't read it.
describe('og:image size', () => {
  test('a cover declares its real size, not 1200×630', async () => {
    expect(ogSize(await post('understanding-react-hooks'))).toEqual(sizeOfPublic('/images/antelope-canyon.jpg'));
  });

  test('a generated card declares 1200×630', async () => {
    expect(ogSize(await post('code-block-features-showcase'))).toEqual({ width: 1200, height: 630 });
  });

  test("a chapter declares its book cover's real size", async () => {
    const md = await chapterMetadata({ params: Promise.resolve({ slug: 'sample-book', chapter: ['setup'] }) });
    expect(ogSize(md)).toEqual(sizeOfPublic('/images/flowers.jpg'));
  });

  test('a series landing page declares its cover size', async () => {
    const md = await seriesMetadata({ params: Promise.resolve({ slug: 'nextjs-deep-dive' }) });
    expect(ogSize(md)).toEqual(sizeOfPublic('/images/cappadocia.jpg'));
  });

  test('a cover served from the CDN is measured from its local copy', async () => {
    siteConfig.images.cdnBaseUrl = CDN;
    const md = await post('understanding-react-hooks');
    expect(shareImages(md).og).toBe(`${CDN}/images/antelope-canyon.jpg`);
    expect(ogSize(md)).toEqual(sizeOfPublic('/images/antelope-canyon.jpg'));
  });

  test('a cover that lives only on the CDN declares no size', () => {
    siteConfig.images.cdnBaseUrl = CDN;
    const share = getCoverShareImage('/images/only-on-the-cdn.jpg');
    expect(share).toEqual({ url: `${CDN}/images/only-on-the-cdn.jpg`, source: 'cover' });
    const md = buildArticleMetadata({ locale: 'en', title: 'T', ogImage: share });
    expect(md.openGraph?.images).toEqual([{ url: `${CDN}/images/only-on-the-cdn.jpg`, alt: 'T' }]);
    expect((md.twitter as { card?: string }).card).toBe('summary_large_image');
  });

  test('the site default declares the real size of ogImage', () => {
    expect(siteOpenGraph('en').images).toEqual([{ url: siteConfig.ogImage, ...sizeOfPublic(siteConfig.ogImage) }]);
  });

  test('a cache-busted ogImage keeps its query in the URL and still declares its size', () => {
    siteConfig.ogImage = `${SITE_OG_IMAGE}?v=2`;
    expect(siteOpenGraph('en').images).toEqual([{ url: `${SITE_OG_IMAGE}?v=2`, ...sizeOfPublic(SITE_OG_IMAGE) }]);
    expect(getCoverShareImage(undefined)).toEqual({ url: `${SITE}${SITE_OG_IMAGE}?v=2`, source: 'site', ...sizeOfPublic(SITE_OG_IMAGE) });
  });

  test('a cache-busted cover is measured when served from the site, not from a CDN', () => {
    const cover = '/images/antelope-canyon.jpg';
    expect(getCoverShareImage(`${cover}?v=2`)).toEqual({ url: `${SITE}${cover}?v=2`, source: 'cover', ...sizeOfPublic(cover) });
    // On a CDN a query can be a resize transform, so the file's size may not be what is served.
    siteConfig.images.cdnBaseUrl = CDN;
    expect(getCoverShareImage(`${cover}?w=600`)).toEqual({ url: `${CDN}${cover}?w=600`, source: 'cover' });
  });
});
