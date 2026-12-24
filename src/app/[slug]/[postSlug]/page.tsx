import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { siteConfig } from '../../../../site.config';
import { getPostsBasePath, isNonDefaultLocale, localizeUrl } from '@/lib/urls';
import { buildRedirectMetadata, siteOpenGraph } from '@/lib/metadata';
import { getTranslator, resolveLocaleValue } from '@/lib/i18n';
import RedirectPage from '@/components/RedirectPage';
import RenderPostPage from '@/components/RenderPostPage';
import PostLayout from '@/layouts/PostLayout';
import SimpleLayout from '@/layouts/SimpleLayout';
import PostsListingBody from '@/components/page-bodies/PostsListingBody';
import SeriesPrefixListingBody from '@/components/page-bodies/SeriesPrefixListingBody';
import SeriesIndexBody from '@/components/page-bodies/SeriesIndexBody';
import BooksIndexBody from '@/components/page-bodies/BooksIndexBody';
import NotesIndexBody from '@/components/page-bodies/NotesIndexBody';
import { prefixedPostParams, resolvePrefixedPost } from '@/lib/route-aliases';
import { localeSecondLevelParams, resolveLocalizedPath, type LocalizedResolution } from '@/lib/locale-routes';
import { safeDecodeParam } from '@/lib/route-params';
import {
  booksIndexMetadata,
  notesListingMetadata,
  postMetadata,
  seriesIndexMetadata,
  seriesMetadata,
  staticPageMetadata,
} from '@/lib/page-metadata';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

export async function generateStaticParams() {
  return [...prefixedPostParams(), ...localeSecondLevelParams()];
}

export const dynamicParams = false;

/** Metadata for the /<locale>/<x> surface — the same builders as the unprefixed routes. */
function localizedMetadata(locale: string, resolution: LocalizedResolution): Metadata {
  switch (resolution?.kind) {
    case 'page':
      return staticPageMetadata(resolution.page);
    case 'postsListing':
      return {
        title: `${getTranslator(locale).t('posts')} | ${resolveLocaleValue(siteConfig.title, locale)}`,
        description: getTranslator(locale).t('posts_description'),
        openGraph: siteOpenGraph(locale),
      };
    case 'seriesIndexListing':
      return seriesIndexMetadata(locale);
    case 'booksListing':
      return booksIndexMetadata(locale);
    case 'notesListing':
      return notesListingMetadata(locale, resolution.page);
    case 'seriesPrefixListing':
      return seriesMetadata({ slug: resolution.seriesSlug, locale, prefix: resolution.prefix, page: resolution.page });
    default:
      return { title: 'Page Not Found' };
  }
}

/** Body for the /<locale>/<x> surface. */
function LocalizedSecondLevel({ locale, resolution }: { locale: string; resolution: LocalizedResolution }) {
  switch (resolution?.kind) {
    case 'page': {
      const page = resolution.page;
      if ((page.layout || 'simple') === 'post') {
        return <PostLayout post={page} locale={locale} commentCategory="staticPages" />;
      }
      return <SimpleLayout post={page} />;
    }
    case 'postsListing':
      return (
        <PostsListingBody
          locale={locale}
          page={resolution.page}
          paginationBasePath={localizeUrl(`/${getPostsBasePath()}`, locale)}
        />
      );
    case 'seriesIndexListing':
      return <SeriesIndexBody locale={locale} />;
    case 'booksListing':
      return <BooksIndexBody locale={locale} />;
    case 'notesListing':
      return <NotesIndexBody locale={locale} page={resolution.page} />;
    case 'seriesPrefixListing':
      return (
        <SeriesPrefixListingBody
          locale={locale}
          seriesSlug={resolution.seriesSlug}
          prefix={resolution.prefix}
          page={resolution.page}
        />
      );
    default:
      notFound();
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; postSlug: string }>;
}): Promise<Metadata> {
  const { slug: prefix, postSlug: rawPostSlug } = await params;

  const localeSlug = safeDecodeParam(prefix);
  if (isNonDefaultLocale(localeSlug)) {
    return localizedMetadata(localeSlug, resolveLocalizedPath(localeSlug, [rawPostSlug]));
  }

  const resolution = resolvePrefixedPost(prefix, rawPostSlug);

  if (!resolution) {
    return { title: 'Post Not Found' };
  }

  const { post } = resolution;

  // For redirect pages, return minimal metadata pointing to the canonical URL
  if (resolution.kind === 'redirect') {
    return buildRedirectMetadata({ title: post.title, to: resolution.to });
  }

  return postMetadata(post);
}

export default async function PrefixPostPage({
  params,
}: {
  params: Promise<{ slug: string; postSlug: string }>;
}) {
  const { slug: prefix, postSlug: rawPostSlug } = await params;

  const localeSlug = safeDecodeParam(prefix);
  if (isNonDefaultLocale(localeSlug)) {
    const localized = resolveLocalizedPath(localeSlug, [rawPostSlug]);
    if (!localized) notFound();
    return <LocalizedSecondLevel locale={localeSlug} resolution={localized} />;
  }

  const resolution = resolvePrefixedPost(prefix, rawPostSlug);
  if (!resolution) {
    notFound();
  }

  // If the canonical URL differs from the current path, render a redirect page.
  if (resolution.kind === 'redirect') {
    return <RedirectPage to={resolution.to} />;
  }

  return <RenderPostPage post={resolution.post} locale={DEFAULT_LOCALE} />;
}
