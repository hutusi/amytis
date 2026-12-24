'use client';

import { useId, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { resolveActiveCollection } from '@/lib/collections';
import Link from 'next/link';
import IntentLink from './IntentLink';
import type { CollectionContext, PostNavItem } from '@/lib/content/types';
import { useLanguage } from './LanguageProvider';
import { getPostUrl, getPostUrlInCollection, localizeUrl } from '@/lib/urls';
import PrevNextNav from './PrevNextNav';
import MetaLabel from './ui/MetaLabel';
import { padNumber } from '@/lib/format-utils';

interface SeriesListProps {
  seriesSlug?: string;
  seriesTitle?: string;
  posts?: PostNavItem[];
  collectionContexts?: CollectionContext[];
  /** getPostUrl of the open post. Not its slug: a collection may hold two posts with the same one. */
  currentUrl: string;
}

/** Mobile series/collection list shown above the article body. */
export function SeriesListView({ seriesSlug, seriesTitle, posts, collectionContexts, currentUrl, collectionParam }: SeriesListProps & { collectionParam: string | null }) {
  const { t, language } = useLanguage();
  const activeCollection = resolveActiveCollection(collectionContexts, collectionParam);

  const effectiveSlug = activeCollection?.slug ?? seriesSlug;
  const effectiveTitle = activeCollection?.title ?? seriesTitle;
  const effectivePosts = activeCollection?.posts ?? posts;
  const isCollectionContext = !!activeCollection;

  const postHref = (post: PostNavItem) =>
    isCollectionContext ? getPostUrlInCollection(post, activeCollection!.slug) : getPostUrl(post);

  const [isExpanded, setIsExpanded] = useState(false);
  const listId = useId();

  if (!effectivePosts || effectivePosts.length === 0) return null;

  const currentIndex = effectivePosts.findIndex(p => getPostUrl(p) === currentUrl);
  const prevPost = currentIndex > 0 ? effectivePosts[currentIndex - 1] : null;
  const nextPost = currentIndex < effectivePosts.length - 1 ? effectivePosts[currentIndex + 1] : null;

  return (
    <div data-testid="series-list" className="ink-card p-5">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <Link
          href={localizeUrl(`/series/${effectiveSlug}`, language)}
          className="group flex items-center gap-2 no-underline"
        >
          <MetaLabel tone="accent">
            {isCollectionContext ? t('collection') : t('series')}
          </MetaLabel>
          <span className="text-[10px] text-muted">•</span>
          <span className="text-sm font-serif font-bold text-heading group-hover:text-accent transition-colors">
            {effectiveTitle}
          </span>
        </Link>
        <span className="text-xs font-mono text-muted bg-surface-soft px-2 py-0.5 rounded-full">
          {currentIndex + 1}/{effectivePosts.length}
        </span>
      </div>

      {/* Progress bar */}
      <div className="h-1 bg-surface-soft rounded-full overflow-hidden mb-4">
        <div
          className="h-full bg-accent/60 rounded-full transition-all duration-500"
          style={{ width: `${((currentIndex + 1) / effectivePosts.length) * 100}%` }}
        />
      </div>

      {/* Prev / Next navigation */}
      <div className="mb-3">
        <PrevNextNav
          prev={prevPost ? { href: postHref(prevPost), title: prevPost.title } : null}
          next={nextPost ? { href: postHref(nextPost), title: nextPost.title } : null}
        />
      </div>

      {/* Toggle to expand full list */}
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        aria-expanded={isExpanded}
        aria-controls={listId}
        className="w-full flex items-center justify-center gap-2 py-2 text-xs font-sans text-muted hover:text-accent transition-colors"
      >
        <span className="divider-hairline" />
        <span className="flex items-center gap-1">
          {isExpanded ? t('hide') : t('all_posts')}
          <svg
            className={`w-3 h-3 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
            fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </span>
        <span className="divider-hairline" />
      </button>

      {/* Collapsible posts list */}
      {isExpanded && (
        <ol id={listId} className="space-y-2 mt-3 animate-slide-down">
          {effectivePosts.map((post, index) => {
            const isCurrent = getPostUrl(post) === currentUrl;
            const isPast = index < currentIndex;

            return (
              <li key={getPostUrl(post)}>
                {isCurrent ? (
                  <div aria-current="page" className="flex items-center gap-3 py-1.5 px-2 -mx-2 rounded-lg bg-accent/5">
                    <span className="flex-shrink-0 w-5 h-5 rounded-full bg-accent text-accent-contrast text-[10px] font-mono font-bold flex items-center justify-center">
                      {padNumber(index + 1)}
                    </span>
                    <span className="text-sm font-semibold text-accent truncate">
                      {post.title}
                    </span>
                  </div>
                ) : (
                  <IntentLink
                    href={postHref(post)}
                    className="group flex items-center gap-3 py-1.5 px-2 -mx-2 rounded-lg hover:bg-surface-soft no-underline transition-colors"
                  >
                    <span className={`flex-shrink-0 w-5 h-5 rounded-full text-[10px] font-mono font-bold flex items-center justify-center transition-colors ${
                      isPast
                        ? 'bg-accent/20 text-accent'
                        : 'bg-surface-soft text-muted group-hover:bg-surface-raised'
                    }`}>
                      {padNumber(index + 1)}
                    </span>
                    <span className={`text-sm truncate transition-colors ${
                      isPast
                        ? 'text-foreground/70 group-hover:text-foreground'
                        : 'text-muted group-hover:text-foreground'
                    }`}>
                      {post.title}
                    </span>
                  </IntentLink>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {/* Footer */}
      <div className="mt-4 pt-3 border-t border-line">
        <Link
          href={localizeUrl(`/series/${effectiveSlug}`, language)}
          className="text-xs font-sans text-muted hover:text-accent transition-colors no-underline flex items-center gap-1"
        >
          {isCollectionContext ? t('view_full_collection') : t('view_full_series')}
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      </div>
    </div>
  );
}

/**
 * Reads `?collection=` and renders the view. `useSearchParams` bails the
 * surrounding Suspense boundary out of static prerendering, so layouts pass
 * `<SeriesListView collectionParam={null} … />` as the boundary's fallback: the
 * exported HTML then carries the default (series-context) rendering instead
 * of an empty hole that pops in after hydration.
 */
export default function SeriesList(props: SeriesListProps) {
  const collectionParam = useSearchParams().get('collection');
  return <SeriesListView {...props} collectionParam={collectionParam} />;
}
