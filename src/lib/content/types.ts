/**
 * Shared content data-layer types. This module must have ZERO runtime
 * imports — client components import these types freely, and a value
 * import here would drag `fs`-backed code into the client bundle.
 */
import type { Heading } from '../text-metrics';

export type { Heading };

/**
 * The category a post gets when its frontmatter names none. It is stored as
 * this English sentinel in every tree; pages show it through
 * `categoryLabel()` so a locale tree reads it in its own language.
 */
export const DEFAULT_CATEGORY = 'Uncategorized';

export interface ExternalLink {
  name: string;
  url: string;
}

export type CollectionItem =
  | { series: string; exclude?: string[]; label?: string }
  | { post: string; label?: string };

/**
 * The minimal post fields the series/collection navigation UIs need — enough
 * to build links (getPostUrl reads slug + series) and render labels. Series and
 * collection lists cross the server→client boundary for every post in a series;
 * projecting to this keeps sibling article bodies out of the RSC payload.
 */
export interface PostNavItem {
  slug: string;
  title: string;
  date: string;
  series?: string;
  /** Locale tree the post came from; absent means the default locale. */
  locale?: string;
}

/**
 * Props of a client component that renders content records. Everything a
 * client component receives is serialized into the page's RSC payload, used
 * or not, and TypeScript accepts a full PostData/NoteData/FlowData where a
 * narrower type is asked for, so a page could ship whole article sources
 * unnoticed. With the body fields forbidden, passing a full record fails the
 * typecheck: project it first (toPostListItems, toNoteListItems,
 * toFlowIndexItems, toPostNavItems).
 */
export type ClientSafe<T> = T & {
  content?: never;
  renderedHtml?: never;
  plainText?: never;
};

export interface CollectionContext {
  slug: string;
  title: string;
  posts: PostNavItem[];
}

export interface PostData {
  slug: string;
  title: string;
  subtitle?: string;
  date: string;
  excerpt: string;
  category: string;
  tags: string[];
  authors: string[];
  layout?: string;
  series?: string;
  seriesTitle?: string;
  coverImage?: string;
  sort?: 'date-desc' | 'date-asc' | 'manual';
  posts?: string[];
  type?: 'collection';
  items?: CollectionItem[];
  featured?: boolean;
  pinned?: boolean;
  draft?: boolean;
  latex?: boolean;
  toc?: boolean;
  commentable?: boolean;
  externalLinks?: ExternalLink[];
  redirectFrom?: string[];
  /** Permanent RSS <guid> / Atom <id> override; defaults to the page URL. */
  feedId?: string;
  readingMinutes: number;
  wordCount: number;
  content: string;
  renderedHtml?: string;
  plainText?: string;
  headings: Heading[];
  /** Public-relative base path used for resolving co-located images (e.g. "posts/my-post" or "posts" for root flat files). */
  imageBaseSlug: string;
  sourceFormat?: 'markdown' | 'rst';
  /** Locale tree this post was loaded from (siteConfig.i18n.defaultLocale for the content/ root tree). */
  locale: string;
  /** Tree-relative, extension-stripped source identity — the twin key across locale trees (io.treePathFor). */
  treePath: string;
}

/** What a post card (PostList) renders, plus what getPostUrl needs to link it. */
export type PostListItem = Pick<
  PostData,
  | 'slug'
  | 'title'
  | 'subtitle'
  | 'date'
  | 'excerpt'
  | 'category'
  | 'tags'
  | 'series'
  | 'coverImage'
  | 'draft'
  | 'readingMinutes'
  | 'locale'
>;

/** What a note's timeline entry renders. */
export interface NoteListItem {
  slug: string;
  title: string;
  date: string;
  excerpt: string;
  tags: string[];
  /** Locale tree the note came from: links must stay in it. */
  locale: string;
}
