import { safeDecodeParam } from '@/lib/route-params';
import { isFeatureEnabled } from '@/lib/features';
import { getAllNotes, getNoteBySlug } from '@/lib/content/notes';
import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { siteConfig } from '../../../../site.config';
import NoteDetailBody from '@/components/page-bodies/NoteDetailBody';
import { noteMetadata } from '@/lib/page-metadata';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

export function generateStaticParams() {
  if (!isFeatureEnabled('flow')) return [{ slug: '_' }];
  const notes = getAllNotes();
  if (notes.length === 0) return [{ slug: '_' }];
  // Work around Next dev static-param checks for percent-encoded Unicode paths
  // under `output: "export"` by including encoded variants only in development.
  const slugs = new Set<string>();
  for (const note of notes) {
    slugs.add(note.slug);
    if (process.env.NODE_ENV !== 'production') {
      slugs.add(encodeURIComponent(note.slug));
    }
  }
  return Array.from(slugs).map(slug => ({ slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug: rawSlug } = await params;
  const note = getNoteBySlug(safeDecodeParam(rawSlug)) ?? getNoteBySlug(rawSlug);
  return note ? noteMetadata(note) : { title: 'Not Found' };
}

export default async function NotePage({ params }: { params: Promise<{ slug: string }> }) {
  if (!isFeatureEnabled('flow')) notFound();
  const { slug: rawSlug } = await params;
  const slug = safeDecodeParam(rawSlug);
  const note = getNoteBySlug(slug) ?? getNoteBySlug(rawSlug);
  if (!note) notFound();
  return <NoteDetailBody locale={DEFAULT_LOCALE} noteSlug={note.slug} />;
}
