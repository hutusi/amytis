import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { siteConfig } from '../../../../../site.config';
import { getPostsBasePath, isNonDefaultLocale, localizeUrl } from '@/lib/urls';
import { siteOpenGraph } from '@/lib/metadata';
import { getTranslator, resolveLocaleValue } from '@/lib/i18n';
import RenderPostPage from '@/components/RenderPostPage';
import PostsListingBody from '@/components/page-bodies/PostsListingBody';
import SeriesPrefixListingBody from '@/components/page-bodies/SeriesPrefixListingBody';
import SeriesLandingBody from '@/components/page-bodies/SeriesLandingBody';
import NotesIndexBody from '@/components/page-bodies/NotesIndexBody';
import NoteDetailBody from '@/components/page-bodies/NoteDetailBody';
import BookLandingBody from '@/components/page-bodies/BookLandingBody';
import BookChapterBody from '@/components/page-bodies/BookChapterBody';
import {
  localeDeepParams,
  resolveLocalizedPath,
  type LocalizedResolution,
} from '@/lib/locale-routes';
import { safeDecodeParam } from '@/lib/route-params';
import { bookMetadata, chapterMetadata, noteMetadata, postMetadata, seriesMetadata } from '@/lib/page-metadata';

/**
 * Deep locale-prefixed paths (three or more segments): /zh/posts/<slug>,
 * /zh/series/<s>[/page/<n>], /zh/books/<b>/<...chapter>, /zh/notes/<slug>,
 * and listing pagination. The unprefixed tree serves these shapes through its
 * literal section routes; under a locale prefix they all funnel through this
 * catch-all because a sibling [locale] segment cannot coexist with [slug].
 * A dynamic [postSlug] sibling and this [...rest] catch-all CAN coexist —
 * Next tracks dynamic and catch-all slots separately at each tree level.
 */

export async function generateStaticParams() {
  const params = localeDeepParams();
  // Placeholder keeps Next.js happy with output: export when no locale trees exist.
  // dynamicParams = false ensures any unrecognised path returns 404.
  return params.length > 0 ? params : [{ slug: '_', postSlug: '_', rest: ['_'] }];
}

export const dynamicParams = false;

type DeepParams = Promise<{ slug: string; postSlug: string; rest: string[] }>;

function resolveFromParams(slug: string, postSlug: string, rest: string[]): { locale: string; resolution: LocalizedResolution } | null {
  const locale = safeDecodeParam(slug);
  if (!isNonDefaultLocale(locale)) return null;
  return { locale, resolution: resolveLocalizedPath(locale, [postSlug, ...rest]) };
}

export async function generateMetadata({ params }: { params: DeepParams }): Promise<Metadata> {
  const { slug, postSlug, rest } = await params;
  const resolved = resolveFromParams(slug, postSlug, rest);
  if (!resolved) return { title: 'Page Not Found' };
  const { locale, resolution } = resolved;
  switch (resolution?.kind) {
    case 'post':
      return postMetadata(resolution.post);
    case 'seriesPage':
      return seriesMetadata({ slug: resolution.seriesSlug, locale, page: resolution.page });
    case 'seriesPrefixListing':
      return seriesMetadata({ slug: resolution.seriesSlug, locale, prefix: resolution.prefix, page: resolution.page });
    case 'postsListing':
      return {
        title: `${getTranslator(locale).t('posts')} | ${resolveLocaleValue(siteConfig.title, locale)}`,
        description: getTranslator(locale).t('posts_description'),
        openGraph: siteOpenGraph(locale),
      };
    case 'notesListing':
      return { title: `${getTranslator(locale).t('notes')} | ${resolveLocaleValue(siteConfig.title, locale)}`, openGraph: siteOpenGraph(locale) };
    case 'book':
      return bookMetadata(resolution.book);
    case 'chapter':
      return chapterMetadata(resolution.book, resolution.chapter);
    case 'note':
      return noteMetadata(resolution.note);
    default:
      return { title: 'Page Not Found' };
  }
}

export default async function LocaleDeepPage({ params }: { params: DeepParams }) {
  const { slug, postSlug, rest } = await params;
  const resolved = resolveFromParams(slug, postSlug, rest);
  if (!resolved) notFound();
  const { locale, resolution } = resolved;

  switch (resolution?.kind) {
    case 'post':
      return <RenderPostPage post={resolution.post} locale={locale} />;
    case 'seriesPage':
      return <SeriesLandingBody locale={locale} seriesSlug={resolution.seriesSlug} page={resolution.page} />;
    case 'seriesPrefixListing':
      return (
        <SeriesPrefixListingBody
          locale={locale}
          seriesSlug={resolution.seriesSlug}
          prefix={resolution.prefix}
          page={resolution.page}
        />
      );
    case 'postsListing':
      return (
        <PostsListingBody
          locale={locale}
          page={resolution.page}
          paginationBasePath={localizeUrl(`/${getPostsBasePath()}`, locale)}
        />
      );
    case 'notesListing':
      return <NotesIndexBody locale={locale} page={resolution.page} />;
    case 'book':
      return <BookLandingBody locale={locale} bookSlug={resolution.book.slug} />;
    case 'chapter':
      return <BookChapterBody locale={locale} bookSlug={resolution.book.slug} chapterId={resolution.chapter.slug} />;
    case 'note':
      return <NoteDetailBody locale={locale} noteSlug={resolution.note.slug} />;
    default:
      notFound();
  }
}
