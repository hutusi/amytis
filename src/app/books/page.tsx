import { isFeatureEnabled } from '@/lib/features';
import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import BooksIndexBody from '@/components/page-bodies/BooksIndexBody';
import { siteConfig } from '../../../site.config';
import { booksIndexMetadata } from '@/lib/page-metadata';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

export function generateMetadata(): Metadata {
  return booksIndexMetadata(DEFAULT_LOCALE);
}

export default function BooksPage() {
  if (!isFeatureEnabled('books')) notFound();
  return <BooksIndexBody locale={DEFAULT_LOCALE} />;
}
