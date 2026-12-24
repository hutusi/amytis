import type { Metadata } from 'next';
import { siteConfig } from '../../site.config';
import { getAllBooks, type BookChapterData, type BookData } from '@/lib/content/books';
import { getAllNotes, getNoteContentLocales, type NoteData } from '@/lib/content/notes';
import { getListingPosts, getPageContentLocales, getPostContentLocales } from '@/lib/content/posts';
import { getAllSeries, getSeriesData, getSeriesLandingPosts, getSeriesPosts } from '@/lib/content/series';
import type { PostData } from '@/lib/content/types';
import { getTranslator, resolveLocaleValue } from '@/lib/i18n';
import { bookContentLocales, chapterContentLocales, contentSeoUrls } from '@/lib/locale-routes';
import { buildArticleMetadata, createListingMetadata, siteOpenGraph, withSiteAlternates } from '@/lib/metadata';
import { getCoverShareImage, getShareImage } from '@/lib/og-images';
import { firstPage } from '@/lib/pagination';
import {
  absolutePageUrl,
  getBookChapterUrl,
  getBookUrl,
  getDefaultLocale,
  getNoteUrl,
  getPostUrl,
  getSeriesUrl,
  getStaticPageUrl,
  localizeUrl,
} from '@/lib/urls';

/**
 * What goes in a page's <head>, one function per page kind.
 *
 * The same kinds are served by the unprefixed routes and, under a locale
 * prefix, by the `[slug]` catch-alls, so every `generateMetadata` must come
 * here instead of assembling its own: that is what keeps `/posts/x` and
 * `/zh/posts/x` describing themselves alike. The counterpart for the body is
 * src/components/page-bodies/. Generic builders, with no knowledge of content,
 * live in metadata.ts.
 *
 * Posts, notes, static pages, books, chapters and series are self-canonical,
 * translations and later pages of a series included (see contentSeoUrls). The
 * section listings (/posts, /notes, /series, /books) set no canonical link.
 * Entities carry the locale of the tree they come from, so only the listings
 * take one.
 */

const localeOf = (entity: { locale?: string }) => entity.locale ?? getDefaultLocale();

export function postMetadata(post: PostData): Metadata {
  const url = getPostUrl(post);
  const seo = contentSeoUrls(url, getPostContentLocales(post));
  return buildArticleMetadata({
    locale: localeOf(post),
    title: post.title,
    description: post.excerpt,
    publishedTime: post.date,
    authors: post.authors,
    canonicalUrl: seo.canonicalUrl,
    languageAlternates: seo.languageAlternates,
    ogImage: getShareImage({ kind: 'post', pagePath: url, coverImage: post.coverImage }),
    twitterCard: 'summary_large_image',
  });
}

export function noteMetadata(note: NoteData): Metadata {
  const url = localizeUrl(getNoteUrl(note.slug), localeOf(note));
  const seo = contentSeoUrls(url, getNoteContentLocales(note));
  // Notes have no cover: a generated card, or no image at all.
  const card = getShareImage({ kind: 'note', pagePath: url });
  return buildArticleMetadata({
    locale: localeOf(note),
    title: note.title,
    description: note.excerpt,
    publishedTime: note.date,
    canonicalUrl: seo.canonicalUrl,
    languageAlternates: seo.languageAlternates,
    ogImage: card.source === 'card' ? card : undefined,
    twitterCard: card.source === 'card' ? 'summary_large_image' : 'none',
  });
}

/** Static pages (/about): the site's share image, and no article fields. */
export function staticPageMetadata(page: PostData): Metadata {
  const locale = localeOf(page);
  const seo = contentSeoUrls(localizeUrl(getStaticPageUrl(page.slug), locale), getPageContentLocales(page));
  return {
    title: `${page.title} | ${resolveLocaleValue(siteConfig.title, locale)}`,
    description: page.excerpt,
    openGraph: siteOpenGraph(locale),
    alternates: withSiteAlternates({ canonical: seo.canonicalUrl, languages: seo.languageAlternates }),
  };
}

export function bookMetadata(book: BookData): Metadata {
  const locale = localeOf(book);
  const seo = contentSeoUrls(localizeUrl(getBookUrl(book.slug), locale), bookContentLocales(book.slug));
  const share = getCoverShareImage(book.coverImage);
  return buildArticleMetadata({
    locale,
    title: book.title,
    description: book.excerpt,
    type: 'website',
    url: seo.canonicalUrl,
    canonicalUrl: seo.canonicalUrl,
    languageAlternates: seo.languageAlternates,
    ogImage: share,
    twitterCard: share.source === 'cover' ? 'summary_large_image' : 'summary',
  });
}

export function chapterMetadata(book: BookData, chapter: BookChapterData): Metadata {
  const locale = localeOf(book);
  const url = localizeUrl(getBookChapterUrl(book.slug, chapter.slug), locale);
  const seo = contentSeoUrls(url, chapterContentLocales(book.slug, chapter.slug));
  // The book's cover, else the chapter's generated card, else the site image.
  const share = getShareImage({ kind: 'chapter', pagePath: url, coverImage: book.coverImage });
  return buildArticleMetadata({
    locale,
    title: `${chapter.title} - ${book.title}`,
    description: chapter.excerpt,
    url: seo.canonicalUrl,
    canonicalUrl: seo.canonicalUrl,
    languageAlternates: seo.languageAlternates,
    ogImage: share,
    ogImageAlt: chapter.title,
    twitterCard: share.source === 'site' ? 'summary' : 'summary_large_image',
  });
}

/**
 * A series at `/series/<slug>`, or at its own prefix (`/weeklies`) when
 * `prefix` is given. The two are separate pages with separate URLs, and may
 * list different posts (see SeriesPrefixListingBody).
 */
export function seriesMetadata({ slug, locale, prefix, page = 1 }: {
  slug: string;
  locale: string;
  prefix?: string;
  page?: number;
}): Metadata {
  const { t, tWith } = getTranslator(locale);
  const series = getSeriesData(slug, locale);
  const posts = prefix === undefined ? getSeriesLandingPosts(slug, locale) : getSeriesPosts(slug, locale);
  if (!series && posts.length === 0) return { title: 'Series Not Found' };

  // A series can exist without an index file, through its posts' frontmatter.
  const name = series?.title ?? slug;
  const total = firstPage(posts, siteConfig.pagination.series).totalPages;
  const pageSuffix = page > 1 ? ` - ${tWith('page_of_total', { page, total })}` : '';
  const landingPath = prefix === undefined ? getSeriesUrl(slug) : `/${prefix}`;
  const url = absolutePageUrl(localizeUrl(page > 1 ? `${landingPath}/page/${page}` : landingPath, locale));
  const share = getCoverShareImage(series?.coverImage);
  return buildArticleMetadata({
    locale,
    // The page number is in the title itself, so link previews show it too.
    title: `${name}${pageSuffix}`,
    titleSuffix: ` - ${t('series')}`,
    description: series ? series.excerpt : `${posts.length} ${t('posts').toLowerCase()} - ${slug}.`,
    type: 'website',
    url,
    canonicalUrl: url,
    ogImage: share,
    ogImageAlt: name,
    twitterCard: share.source === 'cover' ? 'summary_large_image' : 'summary',
  });
}

export function seriesIndexMetadata(locale: string): Metadata {
  return createListingMetadata({
    locale,
    titleKey: 'series',
    descriptionKey: 'series_subtitle',
    count: Object.keys(getAllSeries(locale)).length,
  });
}

export function booksIndexMetadata(locale: string): Metadata {
  return createListingMetadata({
    locale,
    titleKey: 'books',
    descriptionKey: 'books_subtitle',
    descriptionOneKey: 'books_subtitle_one',
    count: getAllBooks(locale).length,
  });
}

export function postsListingMetadata(locale: string, page = 1): Metadata {
  const posts = getListingPosts(locale);
  if (page > 1) {
    const { totalPages } = firstPage(posts, siteConfig.pagination.posts);
    return createListingMetadata({ locale, titleKey: 'posts', page, totalPages });
  }
  return createListingMetadata({ locale, titleKey: 'posts', descriptionKey: 'posts_subtitle', count: posts.length });
}

export function notesListingMetadata(locale: string, page = 1): Metadata {
  const notes = getAllNotes(locale);
  if (page > 1) {
    const { totalPages } = firstPage(notes, siteConfig.pagination.notes ?? 20);
    return createListingMetadata({ locale, titleKey: 'notes', page, totalPages });
  }
  return createListingMetadata({
    locale,
    titleKey: 'notes',
    descriptionKey: 'notes_subtitle',
    descriptionOneKey: 'notes_subtitle_one',
    count: notes.length,
  });
}
