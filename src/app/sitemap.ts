import { MetadataRoute } from 'next';
import { getAllPosts, getAllPages, getPostContentLocales, getPageContentLocales, getPostsWithLocaleOriginals } from '@/lib/content/posts';
import { getAllFlows } from '@/lib/content/flows';
import { getAllNotes, getNoteContentLocales, getNotesWithLocaleOriginals } from '@/lib/content/notes';
import { getAllBooks, getBookChapter } from '@/lib/content/books';
import { getAllSeries, getSeriesData } from '@/lib/content/series';
import { getAllAuthors, getAuthorSlug, getPostsByAuthor } from '@/lib/content/authors';
import { getAllTags } from '@/lib/content/discovery';
import { isFeatureEnabled } from '@/lib/features';
import {
  bookContentLocales,
  chapterContentLocales,
  contentSeoUrls,
  hasLocaleContent,
} from '@/lib/locale-routes';
import { seriesListingPrefixes } from '@/lib/route-aliases';
import { siteConfig } from '../../site.config';
import {
  absoluteUrl,
  getAuthorUrl,
  getBookChapterUrl,
  getBookUrl,
  getBooksListUrl,
  getFlowUrl,
  getFlowsListUrl,
  getNonDefaultLocales,
  getNoteUrl,
  getNotesListUrl,
  getPostUrl,
  getPostsBasePath,
  getSeriesListUrl,
  getSeriesUrl,
  getSiteUrl,
  getStaticPageUrl,
  getTagUrl,
  localizeUrl,
  withTrailingSlash,
} from '@/lib/urls';

export const dynamic = 'force-static';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

/**
 * `alternates.languages` spread for an entity that exists in ≥2 locale trees
 * (same URL set as contentSeoUrls, x-default included); empty otherwise.
 * `entityUrl` may carry a locale prefix — the set is derived from the
 * unprefixed form, so a twin's default and locale entries get identical blocks.
 */
function languagesFor(
  entityUrl: string,
  locales: string[],
): Pick<MetadataRoute.Sitemap[number], 'alternates'> | Record<string, never> {
  const { languageAlternates } = contentSeoUrls(entityUrl, locales);
  return languageAlternates ? { alternates: { languages: languageAlternates } } : {};
}

/** Locales whose tree holds a series of this slug (default first). */
function seriesContentLocales(seriesSlug: string): string[] {
  return [DEFAULT_LOCALE, ...getNonDefaultLocales()].filter(
    (locale) => Object.hasOwn(getAllSeries(locale), seriesSlug)
  );
}

/**
 * Newest 'YYYY-MM-DD' among `dates`, or undefined so the entry omits
 * lastModified. Listings advertise the date of the newest thing they list —
 * stamping them with the build time (`new Date()`) told crawlers every
 * listing changed on every deploy, which teaches them to ignore the field.
 */
function newestDate(dates: Iterable<string | undefined>): string | undefined {
  let newest = '';
  for (const date of dates) {
    if (date && date > newest) newest = date;
  }
  return newest || undefined;
}

/**
 * Sitemaps must carry RFC 3986 URLs: percent-encode non-ASCII paths (Unicode
 * slugs) without double-encoding the already-encoded tag segments.
 */
function encodeSitemapUrl(url: string): string {
  return new URL(withTrailingSlash(url)).href;
}

/**
 * Every content page of one language tree: static pages, posts, series (at
 * /series and at their own prefix), books with their chapters, notes. The
 * same for each tree, so a kind added here is advertised in all of them.
 * Disabled features are left out, since their routes call notFound(). A page
 * and its translation carry the same `alternates.languages` block; a page
 * without one carries none.
 */
function treeEntries(locale: string): MetadataRoute.Sitemap {
  const entry = (
    path: string,
    lastModified: string | undefined,
    changeFrequency: 'weekly' | 'monthly' | 'yearly',
    priority: number,
    contentLocales: string[] = [locale],
  ) => ({
    url: absoluteUrl(path),
    lastModified,
    changeFrequency,
    priority,
    ...languagesFor(path, contentLocales),
  });
  const inTree = (path: string) => localizeUrl(path, locale);
  const allSeries = isFeatureEnabled('series') ? getAllSeries(locale) : {};
  const books = isFeatureEnabled('books') ? getAllBooks(locale) : [];
  const notes = isFeatureEnabled('flow') ? getAllNotes(locale) : []; // notes share the flow feature

  return [
    // An undated page has the file's mtime for a date.
    ...getAllPages(locale).map((page) =>
      entry(inTree(getStaticPageUrl(page.slug)), page.date, 'yearly', 0.8, getPageContentLocales(page))),
    // getPostUrl reads the locale from the post.
    ...getAllPosts(locale).map((post) =>
      entry(getPostUrl(post), post.date, 'monthly', 0.7, getPostContentLocales(post))),
    // A series folder can be empty: then its own date, or none.
    ...Object.entries(allSeries).map(([slug, posts]) =>
      entry(
        inTree(getSeriesUrl(slug)),
        newestDate(posts.map((post) => post.date)) ?? (getSeriesData(slug, locale)?.date || undefined),
        'monthly', 0.7, seriesContentLocales(slug),
      )),
    ...seriesListingPrefixes(locale)
      .filter(({ seriesSlug }) => Object.hasOwn(allSeries, seriesSlug))
      .map(({ prefix, seriesSlug }) =>
        entry(inTree(`/${prefix}`), newestDate(allSeries[seriesSlug].map((post) => post.date)), 'weekly', 0.7)),
    ...books.flatMap((book) => [
      entry(inTree(getBookUrl(book.slug)), book.date, 'monthly', 0.8, bookContentLocales(book.slug)),
      ...book.chapters
        .filter((ch) => getBookChapter(book.slug, ch.id, locale) !== null) // listed, but not written yet
        .map((ch) => entry(inTree(getBookChapterUrl(book.slug, ch.id)), book.date, 'monthly', 0.7, chapterContentLocales(book.slug, ch.id))),
    ]),
    ...notes.map((note) => entry(inTree(getNoteUrl(note.slug)), note.date, 'monthly', 0.5, getNoteContentLocales(note))),
  ];
}

export default function sitemap(): MetadataRoute.Sitemap {
  const posts = getAllPosts();
  const baseUrl = getSiteUrl();
  const latestPost = newestDate(posts.map((post) => post.date));

  // Feature-aware: the routes for a disabled feature call notFound(), so their
  // URLs must not be advertised. posts is the base surface and always present.
  const seriesEnabled = isFeatureEnabled('series');
  const booksEnabled = isFeatureEnabled('books');
  const flowEnabled = isFeatureEnabled('flow'); // gates both flows and notes

  const seriesEntry = getAllSeries();

  // Flows — detail entries plus year/month listing pages
  const flows = flowEnabled ? getAllFlows() : [];
  const flowUrls = flows.map((flow) => ({
    url: `${baseUrl}${getFlowUrl(flow.slug)}`,
    lastModified: flow.date,
    changeFrequency: 'monthly' as const,
    priority: 0.5,
  }));

  // Year/month buckets → the newest flow date in each.
  const flowYears = new Map<string, string>();
  const flowMonths = new Map<string, string>();
  flows.forEach(flow => {
    const [year, month] = flow.slug.split('/');
    flowYears.set(year, newestDate([flowYears.get(year), flow.date])!);
    flowMonths.set(`${year}/${month}`, newestDate([flowMonths.get(`${year}/${month}`), flow.date])!);
  });

  const flowYearUrls = Array.from(flowYears).map(([year, lastModified]) => ({
    url: `${baseUrl}${getFlowUrl(year)}`,
    lastModified,
    changeFrequency: 'weekly' as const,
    priority: 0.6,
  }));

  const flowMonthUrls = Array.from(flowMonths).map(([ym, lastModified]) => ({
    url: `${baseUrl}${getFlowUrl(ym)}`,
    lastModified,
    changeFrequency: 'weekly' as const,
    priority: 0.6,
  }));

  // Authors — canonical slug URL only (no /authors index route exists)
  const authorUrls = Object.keys(getAllAuthors()).map((name) => ({
    url: `${baseUrl}${getAuthorUrl(getAuthorSlug(name))}`,
    lastModified: newestDate(getPostsByAuthor(name).map((post) => post.date)),
    changeFrequency: 'monthly' as const,
    priority: 0.5,
  }));

  // The other language trees. Their listings follow the gates of the locale
  // route providers: a sparse tree advertises only what it holds.
  const localeUrls: MetadataRoute.Sitemap = getNonDefaultLocales().flatMap((locale) => {
    const entries: MetadataRoute.Sitemap = [];
    const localePosts = getAllPosts(locale);
    const localeLatestPost = newestDate(localePosts.map((post) => post.date));
    const localeSeries = seriesEnabled ? getAllSeries(locale) : {};
    const localeBooks = booksEnabled ? getAllBooks(locale) : [];
    const localeNotes = flowEnabled ? getAllNotes(locale) : [];

    // Section listings — same hasLocaleContent gates as localeHome/SecondLevel params.
    if (hasLocaleContent(locale, 'any')) {
      entries.push({
        url: `${baseUrl}${localizeUrl('/', locale)}`,
        lastModified: newestDate([localeLatestPost, ...localeNotes.map((note) => note.date)]),
        changeFrequency: 'weekly',
        priority: 0.8,
      });
    }
    if (hasLocaleContent(locale, 'posts')) {
      entries.push({
        url: `${baseUrl}${localizeUrl(`/${getPostsBasePath()}`, locale)}`,
        lastModified: localeLatestPost,
        changeFrequency: 'weekly',
        priority: 0.8,
      });
    }
    if (seriesEnabled && hasLocaleContent(locale, 'series')) {
      entries.push({
        url: `${baseUrl}${localizeUrl(getSeriesListUrl(), locale)}`,
        lastModified: newestDate(Object.values(localeSeries).flat().map((post) => post.date)),
        changeFrequency: 'weekly',
        priority: 0.8,
      });
    }
    if (booksEnabled && hasLocaleContent(locale, 'books')) {
      entries.push({
        url: `${baseUrl}${localizeUrl(getBooksListUrl(), locale)}`,
        lastModified: newestDate(localeBooks.map((book) => book.date)),
        changeFrequency: 'weekly',
        priority: 0.8,
      });
    }
    if (flowEnabled && hasLocaleContent(locale, 'notes')) {
      entries.push({
        url: `${baseUrl}${localizeUrl(getNotesListUrl(), locale)}`,
        lastModified: newestDate(localeNotes.map((note) => note.date)),
        changeFrequency: 'weekly',
        priority: 0.7,
      });
    }

    entries.push(...treeEntries(locale));
    return entries;
  });

  // Tag detail pages. Encode the lowercased tag exactly as the Tag component's
  // href does, so special-character tags (spaces, `c#`, `a/b`) stay valid URLs.
  // Same sources getAllTags aggregates, including its feature gate: flows and
  // notes count only when the flow feature is on, so disabled content can't
  // date a post-only tag page (or the /tags index).
  const tagLatest = new Map<string, string>();
  const taggedContent = [
    ...getPostsWithLocaleOriginals(),
    ...(flowEnabled ? [...flows, ...getNotesWithLocaleOriginals()] : []),
  ];
  for (const item of taggedContent) {
    for (const tag of item.tags ?? []) {
      const key = tag.toLowerCase();
      tagLatest.set(key, newestDate([tagLatest.get(key), item.date])!);
    }
  }
  const tagUrls = Object.keys(getAllTags()).map((tag) => ({
    url: `${baseUrl}${getTagUrl(tag)}`,
    lastModified: tagLatest.get(tag.toLowerCase()),
    changeFrequency: 'weekly' as const,
    priority: 0.5,
  }));

  const notes = flowEnabled ? getAllNotes() : [];
  const latestFlow = newestDate(flows.map((flow) => flow.date));
  const latestNote = newestDate(notes.map((note) => note.date));

  const entries: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: newestDate([latestPost, latestFlow, latestNote]),
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: `${baseUrl}/${getPostsBasePath()}`,
      lastModified: latestPost,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/archive`,
      lastModified: latestPost,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/tags`,
      lastModified: newestDate(tagLatest.values()),
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    ...(seriesEnabled
      ? [{
          url: `${baseUrl}${getSeriesListUrl()}`,
          lastModified: newestDate(Object.values(seriesEntry).flat().map((post) => post.date)),
          changeFrequency: 'weekly' as const,
          priority: 0.8,
        }]
      : []),
    ...(booksEnabled
      ? [{
          url: `${baseUrl}${getBooksListUrl()}`,
          lastModified: newestDate(getAllBooks().map((book) => book.date)),
          changeFrequency: 'weekly' as const,
          priority: 0.8,
        }]
      : []),
    ...(flowEnabled
      ? [
          {
            url: `${baseUrl}${getFlowsListUrl()}`,
            lastModified: latestFlow,
            changeFrequency: 'daily' as const,
            priority: 0.8,
          },
          {
            url: `${baseUrl}${getNotesListUrl()}`,
            lastModified: latestNote,
            changeFrequency: 'weekly' as const,
            priority: 0.7,
          },
        ]
      : []),
    ...treeEntries(DEFAULT_LOCALE),
    ...authorUrls,
    ...tagUrls,
    ...flowYearUrls,
    ...flowMonthUrls,
    ...flowUrls,
    // Appended last so every existing default-tree entry stays byte-identical.
    ...localeUrls,
  ];

  // Advertise the canonical trailing-slash form: with trailingSlash: true the
  // export serves /path/index.html, so the bare /path variant is a redirect
  // hop for crawlers on most static hosts.
  return entries.map((entry) => ({
    ...entry,
    url: encodeSitemapUrl(entry.url),
    ...(entry.alternates?.languages
      ? {
          alternates: {
            languages: Object.fromEntries(
              Object.entries(entry.alternates.languages).map(([lang, href]) => [lang, encodeSitemapUrl(String(href))]),
            ),
          },
        }
      : {}),
  }));
}
