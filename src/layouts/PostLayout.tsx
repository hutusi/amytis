import Link from 'next/link';
import { Suspense } from 'react';
import type { BacklinkSource, SlugRegistryEntry } from '@/lib/content/discovery';
import { getAuthorSlug } from '@/lib/content/authors';
import type { PostData, CollectionContext, PostNavItem } from '@/lib/content/types';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import RstRenderer from '@/components/RstRenderer';
import RelatedPosts from '@/components/RelatedPosts';
import SeriesList, { SeriesListView } from '@/components/SeriesList';
import PostSidebar, { PostSidebarView } from '@/components/PostSidebar';
import Comments from '@/components/Comments';
import { resolveCommentable } from '@/lib/comments';
import { metaLabel } from '@/lib/ui-classes';
import ExternalLinks from '@/components/ExternalLinks';
import Backlinks from '@/components/Backlinks';
import Tag from '@/components/Tag';
import ReadingProgressBar from '@/components/ReadingProgressBar';
import MobileToc from '@/components/MobileToc';
import PostNavigation, { PostNavigationView } from '@/components/PostNavigation';
import AuthorCard from '@/components/AuthorCard';
import ShareBar from '@/components/ShareBar';
import ImmersiveToggleButton from '@/components/ImmersiveToggleButton';
import PostReadingShell from '@/components/PostReadingShell';
import Breadcrumbs from '@/components/Breadcrumbs';
import type { BreadcrumbItem } from '@/lib/breadcrumbs';
import { siteConfig } from '../../site.config';
import { categoryLabel, getTranslator } from '@/lib/i18n';
import { getPostUrl, getStaticPageUrl } from '@/lib/urls';

interface PostLayoutProps {
  post: PostData;
  locale: string;
  relatedPosts?: PostData[];
  seriesPosts?: PostNavItem[];
  seriesTitle?: string;
  collectionContexts?: CollectionContext[];
  prevPost?: PostNavItem | null;
  nextPost?: PostNavItem | null;
  backlinks?: BacklinkSource[];
  slugRegistry?: Map<string, SlugRegistryEntry>;
  commentCategory?: 'posts' | 'staticPages';
  /** Trail shown above the header. Opt-in: static pages render through this layout too. */
  breadcrumbs?: BreadcrumbItem[];
}

export default function PostLayout({ post, locale, relatedPosts, seriesPosts, seriesTitle, collectionContexts, prevPost, nextPost, backlinks, slugRegistry, commentCategory = 'posts', breadcrumbs = [] }: PostLayoutProps) {
  const { t } = getTranslator(locale);
  const showToc = siteConfig.posts?.toc !== false && post.toc !== false && post.headings && post.headings.length > 0;
  const hasSeries = !!(post.series && seriesPosts && seriesPosts.length > 0);
  const hasCollections = !!(collectionContexts && collectionContexts.length > 0);
  const showSidebar = showToc || hasSeries || hasCollections;
  const isStaticPage = commentCategory === 'staticPages';
  // Strip baseUrl's trailing slash in both branches — helpers return
  // slash-prefixed paths, and a doubled '//' here splits giscus/disqus
  // comment threads across the two URL forms.
  const siteUrl = siteConfig.baseUrl.replace(/\/+$/, '');
  const postUrl = isStaticPage
    ? `${siteUrl}${getStaticPageUrl(post.slug)}`
    : `${siteUrl}${getPostUrl(post)}`;
  const commentSlug = isStaticPage ? `pages/${post.slug}` : post.slug;
  const bodyRenderer = post.sourceFormat === 'rst'
    ? <RstRenderer content={post.content} html={post.renderedHtml} latex={post.latex} slug={post.imageBaseSlug} slugRegistry={slugRegistry} locale={locale} />
    : <MarkdownRenderer content={post.content} latex={post.latex} slug={post.imageBaseSlug} slugRegistry={slugRegistry} locale={locale} />;

  // The article <header> is identical in both the normal and the immersive
  // article subtrees — extracting it as a variable lets us reference it in
  // both places (only one of the two trees ever mounts, so it renders once).
  // Includes the immersive toggle when the post is in a series.
  const articleHeader = (
    <header data-pagefind-body data-pagefind-filter="type:Post" className="mb-16 border-b border-line pb-8">
      {post.draft && (
        <div className="mb-4">
          <span className="text-xs font-bold text-red-500 bg-red-100 dark:bg-red-900/30 px-2 py-1 rounded tracking-widest uppercase inline-block">
            {t('draft_badge')}
          </span>
        </div>
      )}
      {/* Meta row stays out of search excerpts; the date meta inside is
          still captured (data-pagefind-ignore's default keeps metadata). */}
      <div data-pagefind-ignore className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs font-sans text-muted mb-6">
        <span className="uppercase tracking-widest font-semibold text-accent">
          {categoryLabel(post.category, locale)}
        </span>
        <span className="w-1 h-1 rounded-full bg-surface-raised" />
        <time className="font-mono" dateTime={post.date} data-pagefind-meta="date[datetime]">{post.date}</time>
        <span className="w-1 h-1 rounded-full bg-surface-raised" />
        <span className="font-mono">
          {post.wordCount.toLocaleString()} {t('words')}
        </span>
        <span className="w-1 h-1 rounded-full bg-surface-raised" />
        <span className="font-mono text-muted">{post.readingMinutes} {t('reading_time')}</span>
        {hasSeries && (
          <span className="ml-auto">
            <ImmersiveToggleButton />
          </span>
        )}
      </div>

      <h1 data-pagefind-meta="title" className="text-4xl md:text-5xl font-serif font-bold text-heading leading-tight mb-4">
        {post.title}
      </h1>

      {post.subtitle && (
        <p className="text-xl md:text-2xl font-serif italic text-muted leading-snug mb-6">
          {post.subtitle}
        </p>
      )}

      {siteConfig.posts?.authors?.showInHeader !== false && post.authors.length > 0 && (
        <div className="flex items-center gap-2 mb-8 text-sm font-serif italic text-muted">
          <span>{t('written_by')}</span>
          <div className="flex items-center gap-1">
            {post.authors.map((author, index) => (
              <span key={author} className="flex items-center">
                <Link
                  href={`/authors/${getAuthorSlug(author)}`}
                  className="text-foreground hover:text-accent no-underline transition-colors duration-200"
                >
                  {author}
                </Link>
                {index < post.authors.length - 1 && <span className="mr-1">,</span>}
              </span>
            ))}
          </div>
        </div>
      )}

      {post.excerpt && (
        <p className="text-xl text-foreground font-serif italic leading-relaxed mb-8">
          {post.excerpt}
        </p>
      )}

      {post.tags && post.tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {post.tags.map((tag) => (
            <Tag key={tag} tag={tag} variant="default" />
          ))}
        </div>
      )}
    </header>
  );

  // Props for the `?collection=`-aware navigation components. Each renders
  // inside a Suspense boundary whose fallback is the same component's View
  // with collectionParam={null}, so the static HTML carries the default
  // (series-context) navigation instead of an empty hole.
  const navigationProps = {
    prev: prevPost ?? null,
    next: nextPost ?? null,
    currentUrl: getPostUrl(post),
    collectionContexts,
  };
  const navigation = (
    <Suspense fallback={<PostNavigationView {...navigationProps} collectionParam={null} />}>
      <PostNavigation {...navigationProps} />
    </Suspense>
  );
  const sidebarProps = {
    seriesSlug: hasSeries ? post.series : undefined,
    seriesTitle: hasSeries ? (seriesTitle || post.series) : undefined,
    posts: hasSeries ? seriesPosts : undefined,
    collectionContexts,
    currentUrl: getPostUrl(post),
  };

  // Slim subtree for the immersive overlay: header + body + prev/next nav. We
  // deliberately skip AuthorCard / ShareBar / Comments / RelatedPosts here —
  // the reader is focused on long-form reading; chrome lives in normal mode.
  const overlayArticle = (
    <>
      {articleHeader}
      {bodyRenderer}
      <div className="mt-16 pt-8 border-t border-line">
        {navigation}
      </div>
    </>
  );

  return (
    <PostReadingShell
      post={{ url: getPostUrl(post), title: post.title, headings: post.headings }}
      seriesSlug={hasSeries ? post.series : undefined}
      seriesTitle={hasSeries ? (seriesTitle || post.series) : undefined}
      seriesPosts={hasSeries ? seriesPosts : undefined}
      collectionContexts={collectionContexts}
      overlayArticle={overlayArticle}
    >
      <div className="layout-container">
        <ReadingProgressBar />
        <div className={showSidebar
          ? 'grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-8 items-start print:block'
          : 'max-w-6xl mx-auto'
        }>
          {/* Left sidebar: series nav + page TOC */}
          {showSidebar && (
            <Suspense
              fallback={
                <PostSidebarView
                  {...sidebarProps}
                  headings={showToc ? post.headings : []}
                  shareUrl={postUrl}
                  shareTitle={post.title}
                  collectionParam={null}
                />
              }
            >
              <PostSidebar
                {...sidebarProps}
                headings={showToc ? post.headings : []}
                shareUrl={postUrl}
                shareTitle={post.title}
              />
            </Suspense>
          )}

          <article className="min-w-0 w-full max-w-3xl mx-auto overflow-x-hidden">
            {/* Outside articleHeader: kept out of the search index and the
                immersive overlay, which has its own top bar. */}
            <Breadcrumbs items={breadcrumbs} locale={locale} className="mb-8" />
            {articleHeader}

            {(hasSeries || (collectionContexts && collectionContexts.length > 0)) && (
              <div className="lg:hidden mb-12 print:hidden">
                <Suspense fallback={<SeriesListView {...sidebarProps} collectionParam={null} />}>
                  <SeriesList {...sidebarProps} />
                </Suspense>
              </div>
            )}

            {showToc && <MobileToc headings={post.headings} />}

            {/* Search indexes the header + body only (not related posts, nav,
                comments): see the data-pagefind-body note in CLAUDE.md. */}
            <div data-pagefind-body>{bodyRenderer}</div>

            {siteConfig.posts?.authors?.showAuthorCard !== false && (
              <AuthorCard authors={post.authors} locale={locale} />
            )}

            {post.tags && post.tags.length > 0 && (
              <div className="mt-12 pt-12 border-t border-line flex flex-wrap items-center gap-2">
                <span className={`${metaLabel('muted')} mr-1`}>{t('tags')}</span>
                {post.tags.map((tag) => (
                  <Tag key={tag} tag={tag} variant="default" />
                ))}
              </div>
            )}

            <Backlinks backlinks={backlinks ?? []} locale={locale} />

            <ShareBar
              url={postUrl}
              title={post.title}
              className={showSidebar ? 'mt-8 lg:hidden' : 'mt-8'}
            />

            {resolveCommentable(post.commentable, commentCategory) && (
              <Comments slug={commentSlug} postUrl={postUrl} />
            )}

            {post.externalLinks && post.externalLinks.length > 0 && (
              <ExternalLinks links={post.externalLinks} />
            )}

            {navigation}

            <RelatedPosts posts={relatedPosts || []} locale={locale} />
          </article>
        </div>
      </div>
    </PostReadingShell>
  );
}
