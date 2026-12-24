import { Suspense } from 'react';
import type { PostData } from '@/lib/content/types';
import type { SlugRegistryEntry } from '@/lib/content/discovery';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import RstRenderer from '@/components/RstRenderer';
import SimpleLayoutHeader from '@/components/SimpleLayoutHeader';
import PostSidebar, { PostSidebarView } from '@/components/PostSidebar';
import MobileToc from '@/components/MobileToc';
import Comments from '@/components/Comments';
import { TranslationKey } from '@/i18n/translations';
import { siteConfig } from '../../site.config';
import { resolveCommentable } from '@/lib/comments';
import { absoluteUrl, getStaticPageUrl, localizeUrl } from '@/lib/urls';

interface SimpleLayoutProps {
  post: PostData;
  titleKey?: TranslationKey;
  subtitleKey?: TranslationKey;
  /** What `[[wikilinks]]` open. Posts pass it; on static pages they stay text. */
  slugRegistry?: Map<string, SlugRegistryEntry>;
  /** Path of the page, when it isn't a static page: posts can use this layout too. */
  pagePath?: string;
}

export default function SimpleLayout({ post, titleKey, subtitleKey, slugRegistry, pagePath }: SimpleLayoutProps) {
  const showToc = siteConfig.posts?.toc !== false && post.toc !== false && post.headings?.length > 0;

  // The whole article (header + body) is the search-indexed region.
  const articleContent = (
    <div data-pagefind-body data-pagefind-filter="type:Post">
      <SimpleLayoutHeader
        title={post.title}
        excerpt={post.excerpt}
        titleKey={titleKey}
        subtitleKey={subtitleKey}
      />
      {showToc && <MobileToc headings={post.headings} />}
      {post.sourceFormat === 'rst'
        ? <RstRenderer content={post.content} html={post.renderedHtml} latex={post.latex} slug={post.imageBaseSlug} slugRegistry={slugRegistry} locale={post.locale} />
        : <MarkdownRenderer content={post.content} latex={post.latex} slug={post.imageBaseSlug} slugRegistry={slugRegistry} locale={post.locale} />}
    </div>
  );

  const showComments = resolveCommentable(post.commentable, 'staticPages');
  const currentPath = pagePath ?? localizeUrl(getStaticPageUrl(post.slug), post.locale);
  const pageUrl = absoluteUrl(currentPath);
  // Disqus finds the thread by this. With no locale in it, a page shares its
  // thread with its translations. Giscus goes by the browser's path instead,
  // so there each language has its own.
  const commentSlug = `pages/${post.slug}`;

  return (
    <div className="layout-main">
      {showToc ? (
        <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-8 items-start print:block">
          <Suspense fallback={<PostSidebarView currentUrl={currentPath} headings={post.headings} collectionParam={null} />}>
            <PostSidebar currentUrl={currentPath} headings={post.headings} />
          </Suspense>
          <article className="min-w-0 w-full max-w-3xl overflow-x-hidden">
            {articleContent}
            {showComments && <Comments slug={commentSlug} postUrl={pageUrl} />}
          </article>
        </div>
      ) : (
        <article className="w-full max-w-3xl mx-auto overflow-x-hidden">
          {articleContent}
          {showComments && <Comments slug={commentSlug} postUrl={pageUrl} />}
        </article>
      )}
    </div>
  );
}
