'use client';

import type { ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { useImmersiveReading } from '@/components/ImmersiveReadingProvider';
import ImmersiveReader from '@/components/ImmersiveReader';
import ImmersiveSeriesSidebar from '@/components/ImmersiveSeriesSidebar';
import { useLanguage } from '@/components/LanguageProvider';
import { resolveSeriesScope } from '@/lib/collections';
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
   *  related etc.). Rendered when immersive is off OR the post is read in
   *  neither a series nor a collection. */
  children: ReactNode;
}

/**
 * Post-side analog of BookReadingShell: the normal page, or the reader while
 * the immersive mode is on.
 */
export default function PostReadingShell(props: PostReadingShellProps) {
  const { enabled } = useImmersiveReading();
  return enabled ? <PostReader {...props} /> : <>{props.children}</>;
}

/**
 * The reader for the series or collection the post was opened from. Without
 * one there's no list to move through, so the page stays as it is. A post
 * with no series of its own has no toggle, but a collection's "Immersive
 * reading" button can open it.
 *
 * Apart from the shell because it reads `?collection=`: in the shell, that
 * would leave the whole article out of the exported HTML. The mode is only
 * ever on in the browser.
 */
function PostReader({
  post,
  seriesSlug,
  seriesTitle,
  seriesPosts,
  collectionContexts,
  overlayArticle,
  children,
}: PostReadingShellProps) {
  const { language } = useLanguage();
  const collectionParam = useSearchParams().get('collection');
  const scope = resolveSeriesScope({
    seriesSlug, seriesTitle, posts: seriesPosts, collectionContexts, collectionParam, currentUrl: post.url, locale: language,
  });
  if (!scope) return <>{children}</>;

  return (
    <ImmersiveReader
      rootHref={scope.href}
      rootTitle={scope.title}
      currentTitle={post.title}
      sidebar={<ImmersiveSeriesSidebar scope={scope} currentUrl={post.url} headings={post.headings} />}
    >
      {overlayArticle}
    </ImmersiveReader>
  );
}
