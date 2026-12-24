'use client';

import type { ReactNode } from 'react';
import { useImmersiveReading } from '@/components/ImmersiveReadingProvider';
import ImmersiveReader from '@/components/ImmersiveReader';
import ImmersiveSeriesSidebar from '@/components/ImmersiveSeriesSidebar';
import { useLanguage } from '@/components/LanguageProvider';
import { getSeriesUrl, localizeUrl } from '@/lib/urls';
import type { ClientSafe, CollectionContext, Heading, PostNavItem } from '@/lib/content/types';

interface PostReadingShellProps {
  post: ClientSafe<{ url: string; title: string; headings?: Heading[] }>;
  seriesSlug?: string;
  seriesTitle?: string;
  seriesPosts?: PostNavItem[];
  collectionContexts?: CollectionContext[];
  /** Slim article subtree to render inside the overlay (header + body + nav).
   *  Pre-built in PostLayout so the heavy MarkdownRenderer/RstRenderer is the
   *  same ReactElement reference as in `children` — only one of the two ever
   *  mounts, so the body renders exactly once. */
  overlayArticle: ReactNode;
  /** Full normal-mode layout subtree (sidebar + article + comments + nav +
   *  related etc.). Rendered when immersive is off OR the post is in neither a
   *  series nor a collection. */
  children: ReactNode;
}

/**
 * Post-side analog of BookReadingShell. Branches on the immersive `enabled`
 * flag AND whether the post belongs to a series or a collection — without one
 * there's no meaningful TOC for the overlay sidebar, so the toggle is a no-op
 * and we just render the normal layout. A post with no series of its own has
 * no toggle, but a collection's "Immersive reading" button can open it.
 */
export default function PostReadingShell({
  post,
  seriesSlug,
  seriesTitle,
  seriesPosts,
  collectionContexts,
  overlayArticle,
  children,
}: PostReadingShellProps) {
  const { enabled } = useImmersiveReading();
  const { language } = useLanguage();
  const series = seriesSlug && seriesPosts && seriesPosts.length > 0
    ? { slug: seriesSlug, title: seriesTitle ?? seriesSlug, posts: seriesPosts }
    : collectionContexts?.[0];

  if (!enabled || !series) {
    return <>{children}</>;
  }

  return (
    <ImmersiveReader
      rootHref={localizeUrl(getSeriesUrl(series.slug), language)}
      rootTitle={series.title}
      currentTitle={post.title}
      sidebar={
        <ImmersiveSeriesSidebar
          seriesSlug={series.slug}
          seriesTitle={series.title}
          posts={series.posts}
          collectionContexts={collectionContexts}
          currentUrl={post.url}
          headings={post.headings}
        />
      }
    >
      {overlayArticle}
    </ImmersiveReader>
  );
}
