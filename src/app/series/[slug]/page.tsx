import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { siteConfig } from '../../../../site.config';
import { getSeriesUrl, localizeUrl } from '@/lib/urls';
import SeriesLandingBody from '@/components/page-bodies/SeriesLandingBody';
import RedirectPage from '@/components/RedirectPage';
import { seriesSlugParams, resolveSeriesParam } from '@/lib/route-aliases';
import { isFeatureEnabled } from '@/lib/features';
import { buildRedirectMetadata } from '@/lib/metadata';
import { seriesMetadata } from '@/lib/page-metadata';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

export async function generateStaticParams() {
  if (!isFeatureEnabled('series')) return [{ slug: '_' }];
  return seriesSlugParams();
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug: rawSlug } = await params;
  const resolution = resolveSeriesParam(rawSlug);
  if (resolution.kind === 'alias') {
    return buildRedirectMetadata({
      title: resolution.data.title,
      to: localizeUrl(getSeriesUrl(resolution.canonicalSlug), resolution.data.locale),
    });
  }
  return seriesMetadata({ slug: resolution.slug, locale: DEFAULT_LOCALE });
}

export default async function SeriesPage({ params }: { params: Promise<{ slug: string }> }) {
  if (!isFeatureEnabled('series')) notFound();
  const { slug: rawSlug } = await params;
  const resolution = resolveSeriesParam(rawSlug);
  if (resolution.kind === 'alias') {
    return <RedirectPage to={localizeUrl(getSeriesUrl(resolution.canonicalSlug), resolution.data.locale)} />;
  }
  return <SeriesLandingBody locale={DEFAULT_LOCALE} seriesSlug={resolution.slug} page={1} />;
}
