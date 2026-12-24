import type { CollectionContext, PostNavItem } from '@/lib/content/types';
import { getPostUrl, getPostUrlInCollection, getSeriesUrl, localizeUrl } from '@/lib/urls';

/**
 * The collection a `?collection=<slug>` param selects for a post, or null
 * when the post is read in its own series context (no param, or a param
 * naming a collection the post doesn't belong to).
 */
export function resolveActiveCollection(
  contexts: CollectionContext[] | undefined,
  param: string | null,
): CollectionContext | null {
  if (!param) return null;
  return (contexts ?? []).find((context) => context.slug === param) ?? null;
}

/** The list of posts a reader is moving through: a collection, or the post's own series. */
export interface SeriesScope {
  slug: string;
  title: string;
  posts: PostNavItem[];
  isCollection: boolean;
  /** Position of the open post, or -1 when the list leaves it out (a series' manual order can). */
  currentIndex: number;
  prev: PostNavItem | null;
  next: PostNavItem | null;
  /** The page of the series or collection, in the reader's language tree. */
  href: string;
  /** Link to a post that keeps the reader in this scope. */
  postHref: (post: PostNavItem) => string;
}

/**
 * Work out the scope for a post from the `?collection=` param. Everything
 * that navigates a series (sidebar, mobile list, previous/next, immersive
 * reader) goes through here, so they agree on the list, the position and the
 * links. Null when the post is in no series and no collection is selected.
 */
export function resolveSeriesScope({ seriesSlug, seriesTitle, posts, collectionContexts, collectionParam, currentUrl, locale }: {
  seriesSlug?: string;
  seriesTitle?: string;
  posts?: PostNavItem[];
  collectionContexts?: CollectionContext[];
  collectionParam: string | null;
  /** getPostUrl of the open post. Not its slug: a collection may hold two posts with the same one. */
  currentUrl: string;
  /** Language tree of the page. */
  locale: string;
}): SeriesScope | null {
  const collection = resolveActiveCollection(collectionContexts, collectionParam);
  const slug = collection?.slug ?? seriesSlug;
  const list = collection?.posts ?? posts ?? [];
  if (!slug || list.length === 0) return null;

  const currentIndex = list.findIndex((post) => getPostUrl(post) === currentUrl);
  return {
    slug,
    title: collection?.title ?? seriesTitle ?? slug,
    posts: list,
    isCollection: collection !== null,
    currentIndex,
    prev: list[currentIndex - 1] ?? null,
    next: list[currentIndex + 1] ?? null,
    href: localizeUrl(getSeriesUrl(slug), locale),
    postHref: (post) => (collection ? getPostUrlInCollection(post, collection.slug) : getPostUrl(post)),
  };
}
