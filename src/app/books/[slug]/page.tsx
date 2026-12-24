import { getBookData, getAllBooks } from '@/lib/content/books';
import { isFeatureEnabled } from '@/lib/features';
import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { siteConfig } from '../../../../site.config';
import BookLandingBody from '@/components/page-bodies/BookLandingBody';
import { safeDecodeParam } from '@/lib/route-params';
import { bookMetadata } from '@/lib/page-metadata';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

export async function generateStaticParams() {
  if (!isFeatureEnabled('books')) return [{ slug: '_' }];
  const books = getAllBooks();
  if (books.length === 0) return [{ slug: '_' }];
  return books.map(book => ({ slug: book.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const book = getBookData(safeDecodeParam(slug));
  return book ? bookMetadata(book) : { title: 'Book Not Found' };
}

export default async function BookLandingPage({ params }: { params: Promise<{ slug: string }> }) {
  if (!isFeatureEnabled('books')) notFound();
  const { slug: rawSlug } = await params;
  const slug = safeDecodeParam(rawSlug);
  return <BookLandingBody locale={DEFAULT_LOCALE} bookSlug={slug} />;
}
