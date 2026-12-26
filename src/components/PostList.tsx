import IntentLink from './IntentLink';
import type { PostListItem } from '@/lib/content/types';
import CoverImage from './CoverImage';
import Tag from './Tag';
import { getPostUrl } from '@/lib/urls';
import { categoryLabel, getTranslator } from '@/lib/i18n';
import { cn } from '@/lib/cn';
import { CARD_HOVER, COVER_ZOOM } from '@/lib/ui-classes';

interface PostListProps {
  posts: PostListItem[];
  locale: string;
  showExcerpt?: boolean;
  showTags?: boolean;
  excerptLines?: 1 | 2;
}

export default function PostList({
  posts,
  locale,
  showExcerpt = true,
  showTags = true,
  excerptLines = 2,
}: PostListProps) {
  const { t } = getTranslator(locale);
  if (posts.length === 0) {
    return (
      <div className="text-center py-12 text-muted">
        {t('no_posts')}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {posts.map((post) => (
        <article key={getPostUrl(post)} className="group relative">
          {/* Cover link — sits above card content via z-index, tag/series links use z-10 to appear above it */}
          <IntentLink
            href={getPostUrl(post)}
            className="absolute inset-0 z-0 rounded-2xl"
            aria-label={post.title}
          />

          {/* Content card */}
          <div className={cn('ink-card overflow-hidden transition-all duration-300', CARD_HOVER, 'grid grid-cols-1 min-h-32 sm:min-h-0')}>
            <div className="flex flex-row">
              {/* Thumbnail */}
              <div className="relative w-32 sm:w-48 flex-shrink-0 overflow-hidden bg-surface-soft">
                <IntentLink href={getPostUrl(post)} className="absolute inset-0 z-10 block h-full w-full sm:relative" tabIndex={-1} aria-hidden>
                  <CoverImage
                    src={post.coverImage}
                    title={post.title}
                    slug={post.slug}
                    className={COVER_ZOOM}
                    sizes="(min-width: 640px) 192px, 128px"
                  />
                </IntentLink>
              </div>

              {/* Content */}
              <div className="flex-1 p-4 sm:p-6 flex flex-col overflow-hidden">
                {/* Meta info */}
                <div className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-1 text-xs font-mono text-muted mb-2 sm:mb-3">
                  {categoryLabel(post.category) && (
                    <>
                      <span className="text-accent uppercase tracking-wider break-words min-w-0">{categoryLabel(post.category)}</span>
                      <span className="shrink-0">·</span>
                    </>
                  )}
                  <span className="shrink-0 hidden sm:inline">{post.readingMinutes} {t('reading_time')}</span>
                  <span className="shrink-0 hidden sm:inline">·</span>
                  <span className="shrink-0 whitespace-nowrap">{post.date}</span>
                  {post.draft && (
                    <span className="text-[10px] font-bold text-red-500 bg-red-100 dark:bg-red-900/30 px-1.5 py-0.5 rounded tracking-wider uppercase">
                      {t('draft_badge')}
                    </span>
                  )}
                </div>

                {/* Phone cards are 8rem high and cut what doesn't fit, down to the
                    card's edge. The limit is on this part, not on the card, so
                    that only a category that wraps makes a card higher. The
                    title and the excerpt always keep a whole line, and the tags
                    keep to one row. The 0.5 of padding is for focus rings. */}
                <div className="-mx-0.5 -mb-4 flex max-h-[5.375rem] flex-1 flex-col overflow-hidden px-0.5 pb-4 sm:contents">
                  {/* Title */}
                  <h3 className="font-serif text-base sm:text-xl font-bold text-heading mb-1 sm:mb-2 leading-snug group-hover:text-accent transition-colors line-clamp-2 max-sm:min-h-[1lh]">
                    {post.title}
                  </h3>

                  {/* Excerpt */}
                  {showExcerpt && (post.subtitle || post.excerpt) && (
                    <p className={`text-xs sm:text-sm text-muted leading-relaxed max-sm:min-h-[1lh] ${excerptLines === 1 ? 'line-clamp-1' : 'line-clamp-2 sm:mb-4'}`}>
                      {post.subtitle || post.excerpt}
                    </p>
                  )}

                  {/* Tags */}
                  {showTags && post.tags && post.tags.length > 0 && (
                    <div className="mt-auto flex flex-wrap gap-2 max-sm:-mx-0.5 max-sm:-mb-0.5 max-sm:max-h-6 max-sm:shrink-0 max-sm:overflow-hidden max-sm:p-0.5">
                      {post.tags.slice(0, 3).map(tag => (
                        <Tag key={tag} tag={tag} variant="pill" className="relative z-10 max-sm:max-w-full max-sm:truncate" />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
