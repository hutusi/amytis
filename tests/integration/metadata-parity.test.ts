import { afterAll, afterEach, beforeAll, describe, expect, mock, test } from 'bun:test';
import type { Metadata } from 'next';
import { generateMetadata as topLevel } from '../../src/app/[slug]/page';
import { generateMetadata as prefixPage } from '../../src/app/[slug]/page/[page]/page';
import { generateMetadata as secondLevel } from '../../src/app/[slug]/[postSlug]/page';
import { generateMetadata as deep } from '../../src/app/[slug]/[postSlug]/[...rest]/page';
import { generateMetadata as postDetail } from '../../src/app/posts/[slug]/page';
import { generateMetadata as postsListing } from '../../src/app/posts/page';
import { generateMetadata as postsPage } from '../../src/app/posts/page/[page]/page';
import { generateMetadata as seriesDetail } from '../../src/app/series/[slug]/page';
import { generateMetadata as seriesPage } from '../../src/app/series/[slug]/page/[page]/page';
import { generateMetadata as seriesIndex } from '../../src/app/series/page';
import { generateMetadata as bookDetail } from '../../src/app/books/[slug]/page';
import { generateMetadata as chapterDetail } from '../../src/app/books/[slug]/[...chapter]/page';
import { generateMetadata as booksIndex } from '../../src/app/books/page';
import { generateMetadata as noteDetail } from '../../src/app/notes/[slug]/page';
import { metadata as notesListing } from '../../src/app/notes/page';
import { generateMetadata as notesPage } from '../../src/app/notes/page/[page]/page';
import * as notes from '../../src/lib/content/notes';
import { resolveLocaleValue } from '../../src/lib/i18n';
import { notesListingMetadata } from '../../src/lib/page-metadata';
import { siteConfig } from '../../site.config';

/**
 * A page and its translation are served by different route files, so nothing
 * but this test notices when one of them stops setting a field. Each pair
 * below is the same kind of page in both trees; both must set the same fields.
 *
 * Relies on the tracked zh fixtures (see locale-trees.test.ts).
 */

const pageSizes = { ...siteConfig.pagination };
afterEach(() => { Object.assign(siteConfig.pagination, pageSizes); });

const p = <T,>(params: T) => ({ params: Promise.resolve(params) });
const zh2 = (postSlug: string) => secondLevel(p({ slug: 'zh', postSlug }));
const zh = (postSlug: string, ...rest: string[]) => deep(p({ slug: 'zh', postSlug, rest }));

/** The dotted path of every field that is set, e.g. `openGraph.images.0.url`. */
function fields(value: unknown, path = ''): string[] {
  if (value === undefined || value === null) return [];
  if (typeof value !== 'object') return [path];
  return Object.entries(value).flatMap(([k, v]) => fields(v, path ? `${path}.${k}` : k)).sort();
}

async function expectSameFields(unprefixed: Metadata | Promise<Metadata>, localized: Metadata | Promise<Metadata>) {
  const [a, b] = [await unprefixed, await localized];
  expect(String(b.title)).not.toContain('Not Found');
  expect(fields(b)).toEqual(fields(a));
  expect((a.openGraph as { locale?: string }).locale).toBe('en');
  expect((b.openGraph as { locale?: string }).locale).toBe('zh');
}

const ogUrl = (md: Metadata) => (md.openGraph as { url?: string } | undefined)?.url;

describe('both trees set the same metadata fields', () => {
  const pairs: Array<[string, () => Metadata | Promise<Metadata>, () => Metadata | Promise<Metadata>]> = [
    ['post', () => postDetail(p({ slug: 'i18n-routing-considerations' })), () => zh('posts', 'i18n-routing-considerations')],
    ['post under its series prefix', () => secondLevel(p({ slug: 'digital-garden', postSlug: '01-philosophy' })), () => zh('digital-garden', '01-philosophy')],
    ['static page', () => topLevel(p({ slug: 'about' })), () => zh2('about')],
    ['posts listing', () => postsListing(), () => zh2('posts')],
    ['posts listing, page 2', () => postsPage(p({ page: '2' })), () => zh('posts', 'page', '2')],
    ['series index', () => seriesIndex(), () => zh2('series')],
    ['series', () => seriesDetail(p({ slug: 'digital-garden' })), () => zh('series', 'digital-garden')],
    ['series at its prefix', () => topLevel(p({ slug: 'digital-garden' })), () => zh2('digital-garden')],
    ['books index', () => booksIndex(), () => zh2('books')],
    ['book', () => bookDetail(p({ slug: 'sample-book' })), () => zh('books', 'sample-book')],
    ['chapter', () => chapterDetail(p({ slug: 'sample-book', chapter: ['introduction'] })), () => zh('books', 'sample-book', 'introduction')],
  ];
  for (const [kind, unprefixed, localized] of pairs) {
    test(kind, () => expectSameFields(unprefixed(), localized()));
  }

  test('series, page 2', () => {
    siteConfig.pagination.series = 1;
    return expectSameFields(
      seriesPage(p({ slug: 'digital-garden', page: '2' })),
      zh('series', 'digital-garden', 'page', '2'),
    );
  });

  test('series at its prefix, page 2', () => {
    siteConfig.pagination.series = 1;
    return expectSameFields(
      prefixPage(p({ slug: 'digital-garden', page: '2' })),
      zh('digital-garden', 'page', '2'),
    );
  });
});

// No tracked note is translated, so here each one is its own translation.
describe('both trees set the same metadata fields for notes', () => {
  const real = { ...notes };
  const slug = real.getAllNotes()[0].slug;
  beforeAll(() => {
    mock.module('@/lib/content/notes', () => ({
      ...real,
      getAllNotes: (locale = 'en') => real.getAllNotes().map((note) => ({ ...note, locale })),
      getNoteBySlug: (name: string, locale = 'en') => {
        const note = real.getNoteBySlug(name);
        return note && { ...note, locale };
      },
    }));
  });
  afterAll(() => { mock.module('@/lib/content/notes', () => real); });

  test('note', () => expectSameFields(noteDetail(p({ slug })), zh('notes', slug)));
  test('notes listing', () => expectSameFields(notesListing, zh2('notes')));
  test('notes listing, page 2', () => {
    siteConfig.pagination.notes = 1;
    return expectSameFields(notesPage(p({ page: '2' })), zh('notes', 'page', '2'));
  });
});

describe('later pages of a listing', () => {
  test('say which page they are, in both trees', async () => {
    siteConfig.pagination.series = 1;
    siteConfig.pagination.notes = 1;
    const titles = async (...mds: Array<Metadata | Promise<Metadata>>) => (await Promise.all(mds)).map(md => md.title);
    const en = await titles(
      postsPage(p({ page: '2' })),
      notesListingMetadata('en', 2),
      seriesPage(p({ slug: 'digital-garden', page: '2' })),
      prefixPage(p({ slug: 'digital-garden', page: '2' })),
    );
    for (const title of en) expect(title).toMatch(/ - Page 2 of \d+/);
    const localized = await titles(
      zh('posts', 'page', '2'),
      zh('series', 'digital-garden', 'page', '2'),
      zh('digital-garden', 'page', '2'),
    );
    for (const title of localized) expect(title).toMatch(/ - 第 2 页，共 \d+ 页/);
  });

  // A shared link shows these instead of the page's <title>.
  test('say which page they are in link previews too', async () => {
    siteConfig.pagination.series = 1;
    const social = (md: Metadata) => [(md.openGraph as { title?: string }).title, (md.twitter as { title?: string }).title];
    for (const [md, pageNumber] of [
      [await seriesPage(p({ slug: 'digital-garden', page: '2' })), / - Page 2 of \d+$/],
      [await prefixPage(p({ slug: 'digital-garden', page: '2' })), / - Page 2 of \d+$/],
      [await zh('series', 'digital-garden', 'page', '2'), / - 第 2 页，共 \d+ 页$/],
      [await zh('digital-garden', 'page', '2'), / - 第 2 页，共 \d+ 页$/],
    ] as const) {
      for (const title of social(md)) expect(title).toMatch(pageNumber);
      // The image is the series' cover, on every page.
      expect(JSON.stringify(md.openGraph)).not.toMatch(/"alt":"[^"]*(Page 2|第 2 页)/);
    }
    const first = await seriesDetail(p({ slug: 'digital-garden' }));
    for (const title of social(first)) expect(title).not.toMatch(/Page \d/);
  });

  // Without a description of its own the page inherits the root layout's,
  // which is in the default language.
  test('describe the site in their own language', async () => {
    const description = (locale: string) => resolveLocaleValue(siteConfig.description, locale);
    expect(description('zh')).not.toBe(description('en'));
    expect((await postsPage(p({ page: '2' }))).description).toBe(description('en'));
    expect((await zh('posts', 'page', '2')).description).toBe(description('zh'));
    expect(notesListingMetadata('zh', 2).description).toBe(description('zh'));
  });

  test('a series page 2 is its own canonical page', async () => {
    siteConfig.pagination.series = 1;
    const base = siteConfig.baseUrl.replace(/\/+$/, '');
    for (const [md, path] of [
      [await seriesPage(p({ slug: 'digital-garden', page: '2' })), '/series/digital-garden/page/2/'],
      [await prefixPage(p({ slug: 'digital-garden', page: '2' })), '/digital-garden/page/2/'],
      [await zh('digital-garden', 'page', '2'), '/zh/digital-garden/page/2/'],
    ] as const) {
      expect(md.alternates?.canonical).toBe(`${base}${path}`);
      expect(ogUrl(md)).toBe(`${base}${path}`);
    }
  });
});

test('a chapter shares its canonical URL', async () => {
  const md = await chapterDetail(p({ slug: 'sample-book', chapter: ['introduction'] }));
  expect(ogUrl(md)).toBe(String(md.alternates?.canonical));
});
