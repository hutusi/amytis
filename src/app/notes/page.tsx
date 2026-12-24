import { isFeatureEnabled } from '@/lib/features';
import { siteConfig } from '../../../site.config';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import NotesIndexBody from '@/components/page-bodies/NotesIndexBody';
import { notesListingMetadata } from '@/lib/page-metadata';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

export const metadata: Metadata = notesListingMetadata(DEFAULT_LOCALE);

export default function NotesPage() {
  if (!isFeatureEnabled('flow')) notFound();
  return <NotesIndexBody locale={DEFAULT_LOCALE} page={1} />;
}
