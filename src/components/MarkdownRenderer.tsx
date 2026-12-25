import { PROSE_CLASSES } from '@/lib/prose-classes';
import ReactMarkdown from 'react-markdown';
import { markdownComponents } from '@/components/markdown-components';
import ArticleCopyCleaner from '@/components/ArticleCopyCleaner';
import remarkGfm from 'remark-gfm';
import { rehypeKatexAfter, rehypeKatexBefore } from '@/lib/rehype-katex-provenance';
import KatexStyles from '@/components/KatexStyles';
import remarkDirective from 'remark-directive';
import remarkLiteralTextDirectives from '@/lib/remark-literal-text-directives';
import remarkCodeGroup from '@/lib/remark-code-group';
import remarkGithubAlerts from '@/lib/remark-github-alerts';
import remarkSlideDeck from '@/lib/remark-slide-deck';
import remarkVuepressContainers from '@/lib/remark-vuepress-containers';
import { embedLabels, KATEX_OPTIONS, normalizeMarkdownSource } from '@/lib/markdown-options';
import remarkBookChapterLinks, { type BookChapterLinksOptions } from '@/lib/remark-book-chapter-links';
import rehypeRaw from 'rehype-raw';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeRawHeadingIds from '@/lib/rehype-heading-ids';
import rehypeSlideDeckIds from '@/lib/rehype-slide-deck-ids';
import rehypeHeadingAnchors from '@/lib/rehype-heading-anchors';
import rehypeZoomableImages from '@/lib/rehype-zoomable-images';
import rehypePrintLinkUrls from '@/lib/print-urls';
import rehypeImageMetadata from '@/lib/rehype-image-metadata';
import rehypeMediaPaths from '@/lib/rehype-media-paths';
import rehypeEmbeds from '@/lib/rehype-embeds';
import rehypeFenceMeta from '@/lib/rehype-fence-meta';
import { siteConfig } from '../../site.config';
import { contentTypeLabel, getTranslator } from '@/lib/i18n';
import remarkWikilinks from '@/lib/remark-wikilinks';
import { remarkHeadingIds } from '@/lib/text-metrics';
import { PluggableList } from 'unified';
import type { SlugRegistryEntry } from '@/lib/content/discovery';
import { getSiteUrl } from '@/lib/urls';

interface MarkdownRendererProps {
  content: string;
  /**
   * Locale of the content (its tree), for generated text such as the GFM
   * footnotes heading and back-link labels. Defaults to the site locale.
   */
  locale?: string;
  latex?: boolean;
  slug?: string;
  slugRegistry?: Map<string, SlugRegistryEntry>;
  /**
   * Set when rendering a book chapter. Enables inter-chapter `.md` link
   * rewriting and `:::container` → GitHub Alert conversion (the latter runs
   * for everyone, but the link rewriter needs source-path context).
   */
  bookContext?: BookChapterLinksOptions;
  /**
   * Set when rendering multiple documents on one page (e.g. the flow stream)
   * to keep heading ids unique across documents. Note GFM footnote ids come
   * from remark-rehype and are not prefixed.
   */
  headingIdPrefix?: string;
  /**
   * Append a "#" link to each h2–h4 (rehype-heading-anchors). Off for the
   * flow stream, where many documents share one page.
   */
  headingAnchors?: boolean;
}

export default function MarkdownRenderer({ content, latex = false, slug, slugRegistry, bookContext, headingIdPrefix, headingAnchors = true, locale = siteConfig.i18n.defaultLocale }: MarkdownRendererProps) {
  // remark-rehype generates the footnotes section and back links with
  // English defaults ("Footnotes", "Back to reference 1"); localize them.
  const { t, tWith } = getTranslator(locale);
  const footnoteOptions = {
    footnoteLabel: t('footnotes_label'),
    footnoteBackLabel: (referenceIndex: number, rereferenceIndex: number) =>
      tWith('footnote_back', { n: rereferenceIndex > 1 ? `${referenceIndex + 1}-${rereferenceIndex}` : referenceIndex + 1 }),
  };
  // remark-directive must precede remark-code-group, remark-slide-deck AND
  // remark-vuepress-containers so they see parsed containerDirective nodes.
  // Order vs remark-gfm doesn't matter — they touch disjoint node types.
  // remark-slide-deck runs after remarkHeadingIds so it can reject slide ids
  // that collide with heading ids.
  const remarkPlugins: PluggableList = [
    // Before everything: "16:9" and "10:30" are text, not `:9` / `:30`
    // directives, in headings (ids, as getHeadings restores them too) and prose.
    remarkLiteralTextDirectives,
    // First transformer after that: heading ids come from the same function
    // as the TOC (getHeadings), before wikilinks/containers change heading text.
    headingIdPrefix ? [remarkHeadingIds, { prefix: headingIdPrefix }] : remarkHeadingIds,
    remarkGfm,
    remarkGithubAlerts,
    remarkDirective,
    remarkCodeGroup,
    [remarkSlideDeck, { idPrefix: headingIdPrefix, assetBase: slug }],
    remarkVuepressContainers,
  ];
  if (bookContext) {
    remarkPlugins.push([remarkBookChapterLinks, bookContext]);
  }
  const cdnBaseUrl = siteConfig.images?.cdnBaseUrl ?? '';
  // rehypeFenceMeta must run BEFORE rehypeRaw — rehypeRaw round-trips through HTML
  // serialization, which drops node.data.meta (a non-HTML field). Copying meta to a
  // real data-meta attribute first lets it survive the round trip.
  const rehypePlugins: PluggableList = [
    rehypeFenceMeta,
    rehypeRaw,
    // Ids written in raw HTML exist only now; a slide id among them fails the build.
    rehypeSlideDeckIds,
    // Markdown headings already carry ids (remarkHeadingIds); this only fills
    // in headings that arrive as raw HTML, unique against every existing id.
    headingIdPrefix ? [rehypeRawHeadingIds, { prefix: headingIdPrefix }] : rehypeRawHeadingIds,
    [rehypeImageMetadata, { slug, cdnBaseUrl }],
    [rehypeMediaPaths, { slug, cdnBaseUrl }],
    // After rehypeMediaPaths, so a co-located ./demo.html is already
    // site-absolute: sizes every iframe and gives a local demo its figure.
    [rehypeEmbeds, { siteUrl: getSiteUrl(), labels: embedLabels(locale) }],
  ];

  if (slugRegistry && slugRegistry.size > 0) {
    remarkPlugins.push([remarkWikilinks, { slugRegistry, previewLabel: (type: SlugRegistryEntry['type']) => contentTypeLabel(type, locale) }]);
  }

  if (latex) {
    remarkPlugins.push(remarkMath);
    // The before/after pair records which katex spans rehype-katex generated,
    // so only those take the serialized-string path in the `span` override.
    rehypePlugins.push(rehypeKatexBefore, [rehypeKatex, KATEX_OPTIONS], rehypeKatexAfter);
  }

  // Last, so every heading already has its final id.
  if (headingAnchors) {
    rehypePlugins.push([rehypeHeadingAnchors, { label: t('heading_anchor') }]);
  }
  // Marks images the ImageZoom lightbox may open (not linked or styled ones),
  // and external links whose address the print stylesheet appends.
  rehypePlugins.push(rehypeZoomableImages, rehypePrintLinkUrls);

  return (
    <>
    {latex && <KatexStyles />}
    <ArticleCopyCleaner>
      <div className={PROSE_CLASSES}>
        <ReactMarkdown
          remarkPlugins={remarkPlugins}
          rehypePlugins={rehypePlugins}
          remarkRehypeOptions={footnoteOptions}
          components={markdownComponents(locale)}
        >
          {normalizeMarkdownSource(content, latex)}
        </ReactMarkdown>
      </div>
    </ArticleCopyCleaner>
    </>
  );
}
