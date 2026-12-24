import { isFeatureEnabled } from '@/lib/features';
import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import SeriesIndexBody from '@/components/page-bodies/SeriesIndexBody';
import { siteConfig } from '../../../site.config';
import { seriesIndexMetadata } from '@/lib/page-metadata';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

export function generateMetadata(): Metadata {
  return seriesIndexMetadata(DEFAULT_LOCALE);
}

export default function SeriesIndexPage() {
  if (!isFeatureEnabled('series')) notFound();
  return <SeriesIndexBody locale={DEFAULT_LOCALE} />;
}
