import type { Element, ElementContent, Parents, Properties, Root } from 'hast';
import {
  EMBED_CAPTION,
  EMBED_FRAME,
  EMBED_FRAME_AUTHORED,
  EMBED_FRAME_BARE,
  EMBED_FRAME_LOCAL,
  EMBED_OPEN,
  EMBED_PRINT_NOTE,
} from './ui-classes';
import { stripUrlWhitespace } from './image-utils';

/**
 * How an iframe takes its size (docs/EMBEDS.md):
 * - `authored`: it has an inline `style`, so it renders exactly as written.
 * - `ratio`: numeric `width` and `height` set an aspect ratio at full width.
 * - `height`: a numeric `height` alone (or with a `%` width) sets a fixed height at full width.
 * - `default`: nothing usable, so 16:9 at full width.
 */
export type EmbedSizing =
  | { kind: 'authored' }
  | { kind: 'ratio'; ratio: string }
  | { kind: 'height'; height: number }
  | { kind: 'default' };

export interface EmbedLabels {
  /** The caption link that opens a local embed on its own. */
  open: string;
  /** The print placeholder's text for a local embed's absolute URL. */
  printNote: (url: string) => string;
  /** A feed's stand-in link for a local embed, given its title. */
  feedLink: (title: string) => string;
}

export interface RehypeEmbedsOptions {
  labels: EmbedLabels;
  /**
   * Site origin + base path, no trailing slash. A site-absolute src prints
   * against it, and an absolute src under it (feeds run after
   * rehype-absolute-urls) counts as local.
   */
  siteUrl?: string;
  /**
   * Feed output: a local embed becomes a link to it, since readers strip
   * iframes and run no JavaScript. External iframes pass through unchanged.
   */
  feed?: boolean;
}

const URL_SCHEME_OR_PROTOCOL_RELATIVE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/** A positive pixel count from an iframe width/height (`480`, `"480"`, `"480px"`), else null. */
function pixels(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value !== 'string') return null;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/i.exec(value);
  if (!match) return null;
  const n = Number(match[1]);
  return n > 0 ? n : null;
}

export function classifyEmbedSizing(props: Properties): EmbedSizing {
  if (typeof props.style === 'string' && props.style.trim()) return { kind: 'authored' };
  const height = pixels(props.height);
  if (height === null) return { kind: 'default' };
  const width = pixels(props.width);
  return width === null ? { kind: 'height', height } : { kind: 'ratio', ratio: `${width} / ${height}` };
}

/**
 * Whether an absolute URL is on the site: the same origin (URL parsing folds
 * scheme and host case and drops a default port, so `HTTPS://SITE.TEST:443`
 * matches `https://site.test`) and inside the site's base path, if it has one.
 */
function isUnderSite(src: string, siteUrl: string): boolean {
  let url: URL;
  let site: URL;
  try {
    url = new URL(src);
    site = new URL(siteUrl);
  } catch {
    return false;
  }
  if (url.origin === 'null' || url.origin !== site.origin) return false;
  const base = site.pathname.replace(/\/+$/, '');
  return base === '' || url.pathname === base || url.pathname.startsWith(`${base}/`);
}

/**
 * Whether an iframe src names a page of this site: relative or site-absolute,
 * or absolute under `siteUrl`. Those are the author's own demos, which get a
 * figure with an "open in new tab" link, print and feed fallbacks and the
 * theme/auto-height runtime.
 */
export function isLocalEmbedSrc(rawSrc: unknown, siteUrl?: string): rawSrc is string {
  if (typeof rawSrc !== 'string') return false;
  const src = stripUrlWhitespace(rawSrc);
  if (!src || src.startsWith('#')) return false;
  if (siteUrl && isUnderSite(src, siteUrl)) return true;
  return !URL_SCHEME_OR_PROTOCOL_RELATIVE.test(src);
}

function textContent(node: ElementContent): string {
  if (node.type === 'text') return node.value;
  if (node.type === 'element') return node.children.map(textContent).join('');
  return '';
}

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** The last path segment of a src, without query or fragment ("raft.html"). */
function fileName(src: string): string {
  const path = src.split(/[?#]/)[0] ?? src;
  const last = path.split('/').filter(Boolean).pop() ?? '';
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

function element(tagName: string, properties: Properties, children: ElementContent[] = []): Element {
  return { type: 'element', tagName, properties, children };
}

function isElement(node: ElementContent | undefined, tagName: string): node is Element {
  return node?.type === 'element' && node.tagName === tagName;
}

function absoluteUrl(src: string, siteUrl?: string): string {
  return siteUrl && src.startsWith('/') && !src.startsWith('//') ? `${siteUrl}${src}` : src;
}

/** Sizing on the iframe as data attributes the MarkdownRenderer override reads. */
function applySizing(iframe: Element, sizing: EmbedSizing) {
  const props = iframe.properties;
  props.dataEmbedSizing = sizing.kind;
  if (sizing.kind === 'authored') return;
  // CSS sizes the frame from here; the attributes would only fight it.
  delete props.width;
  delete props.height;
  if (sizing.kind === 'ratio') props.dataEmbedRatio = sizing.ratio;
  if (sizing.kind === 'height') props.dataEmbedHeight = String(sizing.height);
}

function frame(iframe: Element, className: string): Element {
  return element('div', { dataEmbedFrame: '', className: className.split(' ') }, [iframe]);
}

/**
 * Embedded pages, after rehype-raw and rehype-media-paths (so a co-located
 * `./demo.html` is already site-absolute). Every iframe gets its sizing
 * class (`classifyEmbedSizing`). A local one (`isLocalEmbedSrc`) becomes a
 * `figure[data-embed]`: the author's figure, or a new one around a bare
 * iframe. The figure holds the framed iframe, a print-only note with its
 * absolute URL, and a caption row that ends in an "open in new tab" link. A
 * missing `title` falls back to the caption text, then (local only) the file
 * name.
 *
 * The figure is the nearest one around the iframe, through wrapper elements
 * (`<figure><div><iframe>`), until a nested figure takes over.
 *
 * In feed mode, a local iframe is replaced by a link to it instead.
 *
 * An iframe with a `srcdoc` shows that inline document, not its `src` (the
 * fallback for browsers without srcdoc), so it is no local demo: it is only
 * sized, like an external embed.
 *
 * A `sandbox`ed iframe is never linked to, on the page, on paper or in a
 * feed: opened on its own, the page would run at the site's origin without
 * the sandbox the author asked for. It keeps its frame and the theme
 * message, and stays an iframe in feeds, like an external embed.
 */
export default function rehypeEmbeds(options: RehypeEmbedsOptions) {
  const { labels, siteUrl, feed = false } = options;

  /** The figure's caption, created at the end when it has none. */
  const ensureCaption = (figure: Element): Element => {
    const existing = figure.children.find((child): child is Element => isElement(child, 'figcaption'));
    if (existing) return existing;
    const caption = element('figcaption', {});
    figure.children.push(caption);
    return caption;
  };

  const captionText = (figure: Element | undefined): string => {
    const caption = figure?.children.find((child): child is Element => isElement(child, 'figcaption'));
    return caption ? collapse(textContent(caption)) : '';
  };

  /** Page mode: the framed iframe and (unless sandboxed) its print note, in place of the bare iframe. */
  const localParts = (iframe: Element, src: string, sizing: EmbedSizing, sandboxed: boolean): ElementContent[] => [
    frame(iframe, sizing.kind === 'authored' ? EMBED_FRAME_AUTHORED : EMBED_FRAME_LOCAL),
    ...(sandboxed ? [] : [
      element('p', { dataEmbedPrint: '', dataPagefindIgnore: '', className: EMBED_PRINT_NOTE.split(' ') }, [
        { type: 'text', value: labels.printNote(absoluteUrl(src, siteUrl)) },
      ]),
    ]),
  ];

  /** Page mode: the caption row, with the author's caption first and the open link last. */
  const addOpenLink = (figure: Element, src: string) => {
    const caption = ensureCaption(figure);
    const authored = caption.children.filter((child) => child.type !== 'text' || child.value.trim());
    caption.properties = { ...caption.properties, className: EMBED_CAPTION.split(' ') };
    caption.children = [
      ...(authored.length > 0 ? [element('div', {}, caption.children)] : []),
      element('span', { dataPagefindIgnore: '', className: EMBED_OPEN.split(' ') }, [
        element('a', { href: src, target: '_blank', rel: ['noopener'], dataEmbedOpen: '' }, [
          { type: 'text', value: labels.open },
        ]),
      ]),
    ];
  };

  /**
   * Walk `parent`, whose nearest enclosing figure is `figure`. Author
   * figures holding a local demo are collected in `demoFigures` with the
   * src their open link goes to, and finished once the whole tree is seen.
   */
  const walk = (parent: Parents, figure: Element | undefined, demoFigures: Map<Element, { open?: string }>) => {
    for (let i = 0; i < parent.children.length; i++) {
      const child = parent.children[i];
      if (child.type !== 'element') continue;
      if (child.tagName !== 'iframe') {
        walk(child, child.tagName === 'figure' ? child : figure, demoFigures);
        continue;
      }

      const iframe = child;
      // As a browser reads it: a padded ` https://…` is external.
      const src = typeof iframe.properties.src === 'string' ? stripUrlWhitespace(iframe.properties.src) : undefined;
      // Even an empty srcdoc wins over src.
      const showsSrcdoc = iframe.properties.srcDoc != null;
      const local = !showsSrcdoc && isLocalEmbedSrc(src, siteUrl);
      // `sandbox` parses to a token list, empty for a bare attribute.
      const sandboxed = iframe.properties.sandbox != null;
      const title = typeof iframe.properties.title === 'string' && iframe.properties.title.trim()
        ? iframe.properties.title
        : captionText(figure) || (local ? fileName(src) || src : '');
      if (title) iframe.properties.title = title;

      if (feed) {
        if (!local || sandboxed) continue;
        const link = element('p', {}, [
          element('a', { href: src }, [{ type: 'text', value: labels.feedLink(title || src) }]),
        ]);
        parent.children.splice(i, 1, link);
        continue;
      }

      const sizing = classifyEmbedSizing(iframe.properties);
      applySizing(iframe, sizing);

      if (!local) {
        if (sizing.kind !== 'authored') parent.children[i] = frame(iframe, figure ? EMBED_FRAME : EMBED_FRAME_BARE);
        continue;
      }

      if (figure) {
        const parts = localParts(iframe, src, sizing, sandboxed);
        parent.children.splice(i, 1, ...parts);
        i += parts.length - 1;
        const demos = demoFigures.get(figure) ?? {};
        if (!sandboxed) demos.open ??= src;
        demoFigures.set(figure, demos);
        continue;
      }

      const wrapper = element('figure', { dataEmbed: '' }, localParts(iframe, src, sizing, sandboxed));
      if (!sandboxed) addOpenLink(wrapper, src);
      parent.children[i] = wrapper;
    }
  };

  return (tree: Root) => {
    const demoFigures = new Map<Element, { open?: string }>();
    walk(tree, undefined, demoFigures);
    for (const [figure, { open }] of demoFigures) {
      figure.properties = { ...figure.properties, dataEmbed: '' };
      if (open) addOpenLink(figure, open);
    }
  };
}
