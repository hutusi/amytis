import { getBookData, getBookChapter, getAllBooks } from '@/lib/content/books';
import { isFeatureEnabled } from '@/lib/features';
import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { siteConfig } from '../../../../../site.config';
import BookChapterBody from '@/components/page-bodies/BookChapterBody';
import { safeDecodeParam } from '@/lib/route-params';
import { chapterMetadata } from '@/lib/page-metadata';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

/**
 * The chapter route is a catch-all (`[...chapter]`) so that nested chapter ids
 * like `maths/linear/introduction` can be served at `/books/<slug>/maths/linear/introduction`
 * — mapping VuePress-style nested folder paths to URLs 1:1. Single-segment legacy
 * ids continue to work since catch-all matches one-or-more segments.
 */

function chapterIdFromParams(rawChapter: string | string[] | undefined): string {
  if (!rawChapter) return '';
  if (Array.isArray(rawChapter)) {
    return rawChapter.map(safeDecodeParam).join('/');
  }
  return safeDecodeParam(rawChapter);
}

function chapterIdToParamSegments(chapterId: string): string[] {
  return chapterId.split('/').filter(Boolean);
}

export async function generateStaticParams() {
  if (!isFeatureEnabled('books')) return [{ slug: '_', chapter: ['_'] }];
  const books = getAllBooks();
  if (books.length === 0) return [{ slug: '_', chapter: ['_'] }];
  const params: { slug: string; chapter: string[] }[] = [];

  for (const book of books) {
    for (const ch of book.chapters) {
      // Only include chapters whose files exist and parse successfully.
      // A chapter listed in index.mdx but not yet written (or with invalid
      // frontmatter) would cause notFound() at render time, which in
      // output:export dev mode surfaces as a confusing "missing param" 500.
      if (getBookChapter(book.slug, ch.id) !== null) {
        params.push({ slug: book.slug, chapter: chapterIdToParamSegments(ch.id) });
      }
    }
  }

  // Ensure we never return an empty array with output: export
  return params.length > 0 ? params : [{ slug: '_', chapter: ['_'] }];
}

export const dynamicParams = false;

type ChapterPageParams = Promise<{ slug: string; chapter: string[] }>;

export async function generateMetadata({ params }: { params: ChapterPageParams }): Promise<Metadata> {
  const { slug: rawSlug, chapter: rawChapter } = await params;
  const slug = safeDecodeParam(rawSlug);
  const chapterSlug = chapterIdFromParams(rawChapter);

  const book = getBookData(slug);
  const chapter = getBookChapter(slug, chapterSlug);

  return book && chapter ? chapterMetadata(book, chapter) : { title: 'Chapter Not Found' };
}

export default async function BookChapterPage({ params }: { params: ChapterPageParams }) {
  if (!isFeatureEnabled('books')) notFound();
  const { slug: rawSlug, chapter: rawChapter } = await params;
  const slug = safeDecodeParam(rawSlug);
  const chapterSlug = chapterIdFromParams(rawChapter);
  return <BookChapterBody locale={DEFAULT_LOCALE} bookSlug={slug} chapterId={chapterSlug} />;
}
