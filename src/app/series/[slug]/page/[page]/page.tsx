import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { siteConfig } from '../../../../../../site.config';
import { getSeriesListUrl, localizeUrl } from '@/lib/urls';
import SeriesLandingBody from '@/components/page-bodies/SeriesLandingBody';
import RedirectPage from '@/components/RedirectPage';
import { seriesPageParams, resolveSeriesParam } from '@/lib/route-aliases';
import { isFeatureEnabled } from '@/lib/features';
import { buildRedirectMetadata } from '@/lib/metadata';
import { seriesMetadata } from '@/lib/page-metadata';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

export async function generateStaticParams() {
  if (!isFeatureEnabled('series')) return [{ slug: '_', page: '2' }];
  return seriesPageParams();
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string; page: string }> }): Promise<Metadata> {
  const { slug: rawSlug, page } = await params;
  const resolution = resolveSeriesParam(rawSlug);
  if (resolution.kind === 'alias') {
    // Same target the page body redirects to (localized like the alias).
    return buildRedirectMetadata({
      title: resolution.data.title,
      to: localizeUrl(`${getSeriesListUrl()}/${resolution.canonicalSlug}/page/${page}`, resolution.data.locale),
    });
  }
  return seriesMetadata({ slug: resolution.slug, locale: DEFAULT_LOCALE, page: parseInt(page, 10) });
}

export default async function SeriesPage({ params }: { params: Promise<{ slug: string; page: string }> }) {
  if (!isFeatureEnabled('series')) notFound();
  const { slug: rawSlug, page: pageStr } = await params;
  const page = parseInt(pageStr);
  const resolution = resolveSeriesParam(rawSlug);
  if (resolution.kind === 'alias') {
    return <RedirectPage to={localizeUrl(`${getSeriesListUrl()}/${resolution.canonicalSlug}/page/${page}`, resolution.data.locale)} />;
  }
  if (isNaN(page) || page < 2) notFound();
  return <SeriesLandingBody locale={DEFAULT_LOCALE} seriesSlug={resolution.slug} page={page} />;
}
