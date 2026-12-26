import React from 'react';
import { cn } from '@/lib/cn';
import type { Components, ExtraProps } from 'react-markdown';
import ExportedImage from 'next-image-export-optimizer';
import { toHtml } from 'hast-util-to-html';
import RssFeedWidget from '@/components/RssFeedWidget';
import Mermaid from '@/components/Mermaid';
import CodeBlock from '@/components/CodeBlock';
import CodeGroup from '@/components/CodeGroup';
import GithubAlert from '@/components/GithubAlert';
import SlideDeck from '@/components/SlideDeck';
import EmbedControls from '@/components/EmbedControls';
import ExternalLinkIcon from '@/components/ExternalLinkIcon';
import WikilinkPreview from '@/components/WikilinkPreview';
import { shouldBypassImageOptimization } from '@/lib/image-utils';
import { HEADING_ANCHOR_CLASS } from '@/lib/rehype-heading-anchors';
import { isGeneratedKatexSpan } from '@/lib/rehype-katex-provenance';
import { parseFenceMeta } from '@/lib/shiki';
import { isExternalUrl } from '@/lib/urls';

// Content images take the column width up to ~70vw; a slide spans the same
// column, so deck slides share the candidate list.
const CONTENT_IMAGE_SIZES = '(max-width: 768px) 100vw, (max-width: 1200px) 80vw, 70vw';

// Flatten an arbitrary React children tree to its text content. Used by the
// raw-HTML <mermaid> handler below — react-markdown hands us the mermaid
// source as a tree of text nodes (possibly nested through whitespace-only
// wrappers) and the Mermaid component expects a single string.
function flattenChildrenToText(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(flattenChildrenToText).join('');
  if (React.isValidElement(node)) {
    const children = (node.props as { children?: React.ReactNode }).children;
    return flattenChildrenToText(children);
  }
  return '';
}

/** How MarkdownRenderer draws each standard HTML element. */
const ELEMENTS: Components = {
  // No `p` override: paragraphs take PROSE_CLASSES' styling exactly like
  // RstRenderer's sanitized HTML, so Markdown and rST posts set paragraphs
  // identically (line-height via prose-p:leading-loose, prose-lg margins).
  // Explicitly style lists to ensure contrast, keeping the item's own
  // attributes: GFM footnote links point at its id (#user-content-fn-1),
  // and task-list items carry their class.
  li: (props) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { children, node: _node, className, ...rest } = props as React.LiHTMLAttributes<HTMLLIElement> & ExtraProps;
    return <li {...rest} className={cn('text-foreground', className)}>{children}</li>;
  },
  // Explicitly style blockquotes
  blockquote: ({ children }) => <blockquote className="text-foreground border-l-accent italic">{children}</blockquote>,
  // Explicitly style bold text
  strong: ({ children }) => <strong className="text-heading font-semibold">{children}</strong>,
  // Wrap tables in a scrollable container
  table: (props) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { children, node: _node, ...rest } = props as React.TableHTMLAttributes<HTMLTableElement> & ExtraProps;
    return (
      <div className="overflow-x-auto my-8 border border-line rounded-lg">
        <table {...rest} className="min-w-full text-left text-sm">
          {children}
        </table>
      </div>
    );
  },
  // KaTeX output: render each formula's subtree as ONE pre-serialized HTML
  // string. Left as React elements, every glyph span (plus the MathML twin)
  // is serialized into the RSC payload as verbose element JSON and then
  // hydrated node by node — a math-heavy chapter carried ~1 MB of payload
  // and ~15k hydrated nodes. The markup is identical; only the transport
  // changes. `.katex-display` wraps `.katex`, so the outer override
  // swallows the inner one; KaTeX error spans keep the normal path.
  span: (props) => {
    const { node, children, className, ...rest } = props as React.HTMLAttributes<HTMLSpanElement> & ExtraProps;
    const classes = typeof className === 'string' ? className.split(/\s+/) : [];
    const isFormula = classes.includes('katex-display') || (classes.includes('katex') && !classes.includes('katex-error'));
    // Only rehype-katex's own output: an authored raw-HTML span with the
    // same class renders through React, which drops string event handlers.
    if (isFormula && node && isGeneratedKatexSpan(node)) {
      return <span {...rest} className={className} dangerouslySetInnerHTML={{ __html: toHtml(node.children) }} />;
    }
    return <span {...rest} className={className}>{children}</span>;
  },
  // Render 'pre' as a 'div' to allow block-level children
  pre: ({ children }) => <div className="not-prose w-full min-w-0 max-w-full">{children}</div>,
  // Style links individually to avoid hover-all issue
  a: (props) => {
    const { node, className, children, href, target, rel, ...rest } = props as React.AnchorHTMLAttributes<HTMLAnchorElement> & ExtraProps;
    // Heading anchors (rehype-heading-anchors) are styled by their own class
    // and stay empty: the "#" is drawn by CSS.
    if (className === HEADING_ANCHOR_CLASS) {
      return <a {...rest} href={href} className={className} />;
    }
    // Preserve wikilink classes injected by remark-wikilinks — they have their own CSS styling
    if (className?.includes('wikilink')) {
      const { 'data-preview-label': label, 'data-preview-title': title, 'data-preview-excerpt': excerpt, ...attributes } = rest as Record<string, unknown>;
      if (typeof label === 'string' && typeof title === 'string') {
        return (
          <WikilinkPreview
            {...attributes}
            href={href}
            target={target}
            rel={rel}
            className={className}
            preview={{ label, title, excerpt: typeof excerpt === 'string' ? excerpt : undefined }}
          >
            {children}
          </WikilinkPreview>
        );
      }
      return <a {...rest} href={href} target={target} rel={rel} className={className}>{children}</a>;
    }
    const linkClass = "text-accent no-underline hover:underline transition-colors duration-200";
    if (isExternalUrl(href)) {
      // Image-as-link (`[![alt](img)](href)`): an inline arrow after the
      // image looks like a glyph, not a hint. The HAST `node` exposes the
      // pre-override children so we can spot an `<img>` child reliably —
      // by the time react-markdown passes `children` to us, our own `img`
      // override has already replaced the raw <img> with a component.
      const hastChildren = (node && 'children' in node) ? node.children : [];
      const isImageLink = hastChildren.length === 1 && 'tagName' in hastChildren[0] && hastChildren[0].tagName === 'img';
      return (
        <a
          {...rest}
          href={href}
          target={target ?? '_blank'}
          rel={rel ?? 'noopener noreferrer'}
          className={linkClass}
        >
          {children}
          {!isImageLink && <ExternalLinkIcon />}
        </a>
      );
    }
    return <a {...rest} href={href} target={target} rel={rel} className={linkClass}>{children}</a>;
  },
  // Custom code renderer: handles 'mermaid' blocks and syntax highlighting
  code(props: React.ClassAttributes<HTMLElement> & React.HTMLAttributes<HTMLElement> & ExtraProps) {
    const { className, children } = props;
    // [^\s]+ rather than \w+ so fences like ```c++ or ```objective-c++ are detected
    // as `c++` / `objective-c++` and not truncated to `c` at the punctuation boundary.
    const match = /language-([^\s]+)/.exec(className || '');
    const language = match ? match[1] : '';
    const isMultiLine = String(children).includes('\n');

    // In react-markdown v10, 'inline' prop is removed.
    // We use className presence (e.g. language-js) or newline presence to detect code blocks.
    if (match || isMultiLine) {
      if (language === 'mermaid') {
        return <Mermaid chart={String(children).replace(/\n$/, '')} />;
      }
      // react-markdown v10 strips node.data before invoking overrides, so the
      // fence meta is surfaced as a real `data-meta` attribute by rehypeFenceMeta.
      const meta = (props as unknown as Record<string, unknown>)['data-meta'];
      const parsedMeta = parseFenceMeta(typeof meta === 'string' ? meta : undefined);
      return (
        <CodeBlock
          language={language}
          title={parsedMeta.title}
          showLineNumbers={parsedMeta.showLineNumbers}
          highlightLines={parsedMeta.highlightLines}
        >
          {String(children).replace(/\n$/, '')}
        </CodeBlock>
      );
    }

    return (
      <code className={className}>
        {children}
      </code>
    );
  },
  // Ensure video elements are responsive and always show controls
  video: (props: React.ClassAttributes<HTMLVideoElement> & React.VideoHTMLAttributes<HTMLVideoElement> & ExtraProps) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { node: _node, width: _w, height: _h, className: _cls, ...rest } = props;
    return (
      <video
        {...rest}
        controls
        className="max-w-full w-full h-auto rounded-lg my-4"
      />
    );
  },
  // Iframes take the size rehype-embeds chose (docs/EMBEDS.md): numeric
  // width + height keep their ratio at full width, a height alone stays
  // fixed, neither is 16:9. An authored inline style renders as written.
  // Lazy by default so embeds don't block load; `rest` spreads after, so an
  // author's explicit loading= still wins.
  iframe: (props: React.ClassAttributes<HTMLIFrameElement> & React.IframeHTMLAttributes<HTMLIFrameElement> & ExtraProps) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { node: _node, width, height, className, style, ...rest } = props;
    const data = rest as unknown as Record<string, unknown>;
    if (data['data-embed-sizing'] === 'authored') {
      return <iframe loading="lazy" {...rest} width={width} height={height} className={className} style={style} />;
    }
    const ratio = typeof data['data-embed-ratio'] === 'string' ? data['data-embed-ratio'] : undefined;
    const fixedHeight = typeof data['data-embed-height'] === 'string' ? Number(data['data-embed-height']) : undefined;
    const sizeStyle = ratio ? { aspectRatio: ratio } : fixedHeight ? { height: `${fixedHeight}px` } : undefined;
    return (
      <iframe
        loading="lazy"
        {...rest}
        className={sizeStyle ? 'block w-full border-0' : 'block w-full border-0 aspect-video'}
        style={sizeStyle}
      />
    );
  },
  // A local demo's figure (rehype-embeds) mounts the theme sync and
  // auto-height runtime; every other figure renders as written.
  figure: (props: React.HTMLAttributes<HTMLElement> & ExtraProps) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { node: _node, children, ...rest } = props;
    const isEmbed = (rest as Record<string, unknown>)['data-embed'] !== undefined;
    return (
      <figure {...rest}>
        {children}
        {isEmbed && <EmbedControls />}
      </figure>
    );
  },
  // Ensure images are responsive and styled, using optimized image if dimensions exist
  // In development mode, use unoptimized images since WebP versions don't exist yet
  img: (props: React.ClassAttributes<HTMLImageElement> & React.ImgHTMLAttributes<HTMLImageElement> & ExtraProps) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { src, alt, width, height, node: _node, style, ...rest } = props;
    const isDev = process.env.NODE_ENV === 'development';
    const imageSrc = src as string;
    const isExternal = imageSrc?.startsWith('http') || imageSrc?.startsWith('//');

    // A slide of a :::slides deck (remark-slide-deck tags it). Lazy with
    // no blur placeholder: the blur is a separate background-image request
    // that loads eagerly, so a 40-slide deck would fire 40 of them on page
    // load. The deck owns clicks, so the zoom marker is never forwarded.
    const slideNumber = (props as unknown as Record<string, unknown>)['data-slide'];
    if (slideNumber !== undefined) {
      if (isExternal) {
        // A CDN slide: a full URL, or a local one images.cdnBaseUrl
        // rewrote (which keeps the measured size). width/height reserve its
        // box before it loads, as for local slides; the browser corrects
        // the ratio once it arrives.
        // eslint-disable-next-line @next/next/no-img-element
        return <img src={imageSrc} alt={alt || ''} width={width ? Number(width) : 1600} height={height ? Number(height) : 900} loading="lazy" decoding="async" fetchPriority="low" data-slide={String(slideNumber)} className="block h-auto w-full" />;
      }
      return (
        <ExportedImage
          src={imageSrc || ''}
          alt={alt || ''}
          width={width ? Number(width) : 1600}
          height={height ? Number(height) : 900}
          className="block h-auto w-full"
          sizes={CONTENT_IMAGE_SIZES}
          unoptimized={isDev || shouldBypassImageOptimization(imageSrc)}
          placeholder="empty"
          style={(!width || !height) ? { width: '100%', height: 'auto' } : undefined}
          fetchPriority="low"
          data-slide={String(slideNumber)}
        />
      );
    }

    // Author-supplied inline `style` is a strong signal the <img> came from
    // raw HTML inside the markdown (typically inline icons like social-media
    // badges) rather than from a markdown `![alt](src)`. Markdown images
    // never carry a style attribute. Preserve the author's styling and
    // skip optimization for these — wrapping a 22px icon in <ExportedImage>
    // strips the style and renders it at its natural 500px size.
    if (style) {
      // width / height were destructured out of `rest` above, so re-apply
      // them here. Mixed author markup like `<img src="..." width="120"
      // style="border-radius:4px">` should keep its explicit sizing rather
      // than render at the SVG's natural dimensions.
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageSrc}
          alt={alt || ''}
          width={width}
          height={height}
          style={style}
          loading="lazy"
          decoding="async"
          {...rest}
          fetchPriority="low"
        />
      );
    }

    if (!isExternal) {
      const shouldBypassOptimization = shouldBypassImageOptimization(imageSrc);
      return (
        <ExportedImage
          src={imageSrc || ''}
          alt={alt || ''}
          width={width ? Number(width) : 1200}
          height={height ? Number(height) : 900}
          className="max-w-full h-auto rounded-lg my-4"
          sizes={CONTENT_IMAGE_SIZES}
          unoptimized={isDev || shouldBypassOptimization}
          placeholder={shouldBypassOptimization ? 'empty' : 'blur'}
          style={(!width || !height) ? { width: '100%', height: 'auto' } : undefined}
          fetchPriority="low"
          // `rest` isn't spread on this branch; forward the zoom marker.
          data-zoomable={(props as unknown as Record<string, unknown>)['data-zoomable'] as string | undefined}
        />
      );
    }
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={imageSrc} alt={alt || ''} loading="lazy" decoding="async" {...rest} fetchPriority="low" className="max-w-full h-auto rounded-lg my-4" />;
  },
};

/**
 * Every element override of MarkdownRenderer. Adds to the standard ones the
 * elements the Components type doesn't know: web components used in MDX, and
 * the synthetic <code-group> / <github-alert> / <slide-deck> tagNames our
 * remark plugins emit. A deck's buttons and links are in `locale`.
 *
 * VuePress component pass-throughs: imported VuePress books may use Vue
 * components like <Swiper>/<Slide> (image carousel), <ClientOnly>, <HomeHero>,
 * <ChatDemo>, <GlobalTOC>. hast/React lowercases these tags, and without a
 * handler React logs "The tag <swiper> is unrecognized in this browser". Map
 * each one to a passive renderer so the warnings go away and inner content
 * (where it makes sense) still appears as a graceful degradation.
 */
export function markdownComponents(locale: string): Components {
  return {
    ...ELEMENTS,
    'rss-feed': () => <RssFeedWidget />,
    'code-group': CodeGroup,
    'github-alert': GithubAlert,
    'slide-deck': (deckProps: React.ComponentProps<typeof SlideDeck>) => <SlideDeck {...deckProps} locale={locale} />,
    swiper: ({ children }: { children?: React.ReactNode }) => <div className="my-6 space-y-4">{children}</div>,
    slide: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    clientonly: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    globaltoc: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    homehero: () => null,
    chatdemo: () => null,
    // <mermaid>...graph syntax...</mermaid> is the VuePress inline form. We
    // already handle ```mermaid fenced blocks via the `code` renderer above;
    // route the raw-HTML form to the same Mermaid component by flattening
    // the children to a string.
    mermaid: ({ children }: { children?: React.ReactNode }) => (
      <Mermaid chart={flattenChildrenToText(children).trim()} />
    ),
    // <GitHubWrapper>...</GitHubWrapper> wraps GitHub project links / cards
    // in the fenix VuePress book. Pass children through unchanged — they're
    // usually a paragraph or an <a>/<img> the author wants to display.
    githubwrapper: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    // <words type='span' chapter='/' /> is a VuePress word-count widget that
    // we can't reproduce without the upstream counter. Render nothing — the
    // surrounding prose ("全文合计 X 字") degrades to "全文合计  字".
    words: () => null,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}
