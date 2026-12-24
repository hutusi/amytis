import { getAllNotes } from '@/lib/content/notes';
import { isFeatureEnabled } from '@/lib/features';
import { paginationStaticParams } from '@/lib/pagination';
import { siteConfig } from '../../../../../site.config';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import NotesIndexBody from '@/components/page-bodies/NotesIndexBody';
import { notesListingMetadata } from '@/lib/page-metadata';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

const PAGE_SIZE = siteConfig.pagination.notes ?? 20;

export function generateStaticParams() {
  return paginationStaticParams(getAllNotes().length, PAGE_SIZE, {
    enabled: isFeatureEnabled('flow'),
  });
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }): Promise<Metadata> {
  const { page } = await params;
  return notesListingMetadata(DEFAULT_LOCALE, parseInt(page, 10));
}

export default async function NotesPaginatedPage({ params }: { params: Promise<{ page: string }> }) {
  if (!isFeatureEnabled('flow')) notFound();
  const { page: pageStr } = await params;
  const page = parseInt(pageStr, 10);
  if (isNaN(page) || page < 2) notFound();
  return <NotesIndexBody locale={DEFAULT_LOCALE} page={page} />;
}
