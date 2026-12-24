import { buildSlugRegistry, getBacklinks } from '@/lib/content/discovery';
import { getRelatedPosts, getAdjacentPosts } from '@/lib/content/related';
import { getSeriesPosts, getSeriesData, getCollectionsForPost, isSeriesListed, toPostNavItems } from '@/lib/content/series';
import type { PostData, PostNavItem } from '@/lib/content/types';
import PostLayout from '@/layouts/PostLayout';
import SimpleLayout from '@/layouts/SimpleLayout';
import { siteConfig } from '../../site.config';
import { resolveLocaleValue } from '@/lib/i18n';
import { absolutePageUrl, getPostUrl, getSiteUrl } from '@/lib/urls';
import { buildPostJsonLd, serializeJsonLd } from '@/lib/json-ld';
import { getPostBreadcrumbs } from '@/lib/breadcrumbs';
import { getShareImage } from '@/lib/og-images';

/**
 * Shared body for the two routes that render a canonical post —
 * /posts/[slug] and the prefixed [slug]/[postSlug] (series autoPaths /
 * customPaths). Callers resolve the post and handle redirect/notFound;
 * this component owns JSON-LD, the simple-layout branch, and the
 * related/adjacent/backlinks/series assembly.
 */
export default function RenderPostPage({ post, locale }: { post: PostData; locale: string }) {
  const layout = post.layout || 'post';
  // A post of a draft series reads as a standalone one until the series is out.
  const series = post.series && isSeriesListed(post.series, post.locale) ? post.series : undefined;
  const seriesTitle = series ? getSeriesData(series, post.locale)?.title : undefined;
  // One trail for the page and its JSON-LD. Simple-layout posts read like
  // static pages and get none.
  const breadcrumbs = layout === 'post' ? getPostBreadcrumbs({ title: post.title, series }, seriesTitle, locale) : [];

  const jsonLd = buildPostJsonLd({
    post,
    postUrl: absolutePageUrl(getPostUrl(post)),
    siteTitle: resolveLocaleValue(siteConfig.title, locale),
    siteUrl: getSiteUrl(),
    // A cover still wins inside buildPostJsonLd; this is what the page's og:image falls back to.
    defaultOgImage: getShareImage({ kind: 'post', pagePath: getPostUrl(post), coverImage: post.coverImage }).url,
    cdnBaseUrl: siteConfig.images?.cdnBaseUrl ?? '',
    inLanguage: post.locale,
    breadcrumbs,
  });
  const jsonLdScript = (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
  );

  const slugRegistry = buildSlugRegistry(post.locale);

  if (layout === 'simple') {
    return <>{jsonLdScript}<SimpleLayout post={post} slugRegistry={slugRegistry} pagePath={getPostUrl(post)} /></>;
  }

  const relatedPosts = getRelatedPosts(post);
  const { prev, next } = getAdjacentPosts(post);
  const backlinks = getBacklinks(getPostUrl(post), post.locale);
  const collectionContexts = getCollectionsForPost(post);
  // Project to nav items so sibling article bodies stay out of the client payload.
  const seriesPosts: PostNavItem[] = series ? toPostNavItems(getSeriesPosts(series, post.locale)) : [];

  return (
    <>
      {jsonLdScript}
      <PostLayout
        post={post}
        locale={locale}
        relatedPosts={relatedPosts}
        seriesPosts={seriesPosts}
        seriesTitle={seriesTitle}
        collectionContexts={collectionContexts}
        prevPost={prev}
        nextPost={next}
        backlinks={backlinks}
        slugRegistry={slugRegistry}
        breadcrumbs={breadcrumbs}
      />
    </>
  );
}
