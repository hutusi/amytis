import GithubSlugger from 'github-slugger';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkDirective from 'remark-directive';
import { restoreTextDirectives } from './remark-literal-text-directives';
import type { Heading as MdastHeading, Nodes, Root } from 'mdast';
import { normalizeVuepressContainerSyntax } from './remark-vuepress-containers';

/**
 * Shared text metrics for all content formats (Markdown, rST, plain text).
 * Reading-time and word-count must never disagree between pipelines, so the
 * tokenizer, the Han/Latin token definitions, and the pacing constants live
 * here and only here.
 */

export interface Heading {
  id: string;
  text: string;
  level: number;
}

// Reading pace: ~200 Latin words per minute; ~300 Han characters per minute
// (the convention for Chinese text, counted per-character).
const WORDS_PER_MINUTE = 200;
const HAN_CHARS_PER_MINUTE = 300;

// Han character ranges: CJK Unified Ideographs Extension A, CJK Unified
// Ideographs, CJK Compatibility Ideographs.
const HAN_CHAR_RE = /[㐀-䶿一-鿿豈-﫿]/g;
// Latin word: alphanumeric runs allowing apostrophes/hyphens between runs.
const LATIN_WORD_RE = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;

// Fenced code blocks in BOTH CommonMark fence styles (``` and ~~~). A fence's
// body is not prose: it must not count as words or leak into excerpts (TOC
// headings use the real parser instead). Only used with .replace(), which
// resets lastIndex.
const FENCED_CODE_BLOCK_RE = /```[\s\S]*?```|~~~[\s\S]*?~~~/g;

// Shared text-stripping + tokenization used by both `calculateReadingMinutes`
// and `calculateWordCount`. Both metrics need the same view of "what counts
// as a word," so funnel them through a single source of truth.
function countContentTokens(content: string): { latinWords: number; hanChars: number } {
  const text = content
    .replace(/<\/?[^>]+(>|$)/g, "")
    .replace(FENCED_CODE_BLOCK_RE, "")
    .replace(/`[^`]*`/g, "")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#*_~>\-[\]()]/g, " ");
  return countTokenizedText(text);
}

function countTokenizedText(text: string): { latinWords: number; hanChars: number } {
  const hanChars = (text.match(HAN_CHAR_RE) || []).length;
  const latinWords = (text.match(LATIN_WORD_RE) || []).length;
  return { latinWords, hanChars };
}

function minutesFromTokens(latinWords: number, hanChars: number): number {
  const estimatedMinutes = (latinWords / WORDS_PER_MINUTE) + (hanChars / HAN_CHARS_PER_MINUTE);
  return Math.max(1, Math.ceil(estimatedMinutes));
}

/**
 * Estimated minutes-to-read for marked-up content (Markdown / rST converted
 * to Markdown), ceiled to a whole minute and floored at 1. Returns a raw
 * number so layouts can localize via `t('reading_time')` — store-as-number
 * rather than pre-baked "N min read" string lets the locale switch take
 * effect at render time.
 */
export function calculateReadingMinutes(content: string): number {
  const { latinWords, hanChars } = countContentTokens(content);
  return minutesFromTokens(latinWords, hanChars);
}

/**
 * Aggregate word count for marked-up content: Latin word matches plus Han
 * characters. Han is counted per-character (the convention in Chinese
 * typography — "字数" literally means "character count") while Latin counts
 * per whitespace-bounded token. Returns 0 for empty input.
 */
export function calculateWordCount(content: string): number {
  const { latinWords, hanChars } = countContentTokens(content);
  return latinWords + hanChars;
}

/**
 * Reading minutes for already-plain text (e.g. the extracted text of a
 * Python-rendered rST document). Skips markup stripping so pre-stripped
 * input is not double-processed.
 */
export function calculateReadingMinutesFromText(text: string): number {
  const { latinWords, hanChars } = countTokenizedText(text);
  return minutesFromTokens(latinWords, hanChars);
}

/** Word count for already-plain text. See `calculateReadingMinutesFromText`. */
export function calculateWordCountFromText(text: string): number {
  const { latinWords, hanChars } = countTokenizedText(text);
  return latinWords + hanChars;
}

// Wikilinks: keep the display text ([[slug|display]]) or the slug ([[slug]]).
function stripWikilinkSyntax(text: string): string {
  return text
    .replace(/\[\[([^\]|]+?)\|([^\]]+?)\]\]/g, '$2')
    .replace(/\[\[([^\]]+?)\]\]/g, '$1');
}

// Stands in for a tag quoted as inline code, by its number, while generateExcerpt
// strips the real tags and the Markdown around it: the quoted one may hold `_` or
// `*` too. Unicode noncharacters: never in anyone's text.
const QUOTED_TAG_STAND_IN_RE = /\uFDD0(\d+)\uFDD1/g;
// A tag name, then its end or its attributes: not the address in `<https://…>`.
const QUOTED_TAG_RE = /<\/?[a-zA-Z][\w:-]*(?:\s[^<>]*)?\/?>/g;

/** The text of a `code` span, with a stand-in for each tag it quotes. The tags go into `quotedTags`. */
function unwrapInlineCode(code: string, quotedTags: string[]): string {
  // A code span ends with its paragraph: this is text between two stray
  // backticks, and its tags are markup.
  if (/\n\s*\n/.test(code)) return code;
  return code.replace(QUOTED_TAG_RE, tag => `\uFDD0${quotedTags.push(tag) - 1}\uFDD1`);
}

export function generateExcerpt(content: string): string {
  let plain = content.replace(/^#+\s+/gm, '');
  plain = plain.replace(FENCED_CODE_BLOCK_RE, '');
  // ::: container opener/closer lines (VuePress/directive syntax) are pure
  // markup; after fence removal any remaining ones are prose-level.
  plain = plain.replace(/^:{3,}[^\n]*$/gm, '');
  plain = stripWikilinkSyntax(plain);
  // Unwrap inline code BEFORE stripping tags: `<br>` must not become a
  // dangling backtick pair once the tag inside it is deleted.
  const quotedTags: string[] = [];
  plain = plain.replace(/`([^`]+)`/g, (_, code: string) => unwrapInlineCode(code, quotedTags));
  // Raw HTML/JSX tags (custom elements like <rss-feed …/> included).
  plain = plain.replace(/<\/?[a-zA-Z][^>]*>/g, '');
  plain = plain.replace(/!\[[^\]]*\]\([^)]+\)/g, '');
  plain = plain.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  plain = plain.replace(/(\*\*|__|\*|_)/g, '');
  plain = plain.replace(/^>\s+/gm, '');
  // GitHub alert markers survive the blockquote strip above ("> [!NOTE]").
  plain = plain.replace(/\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*/gi, '');
  plain = plain.replace(QUOTED_TAG_STAND_IN_RE, (_, i: string) => quotedTags[Number(i)] ?? '');
  plain = plain.replace(/\s+/g, ' ').trim();

  if (plain.length <= 160) {
    return plain;
  }
  return plain.slice(0, 160).trim() + '...';
}

// Parse-only processor (no transforms run): GFM and directive syntax change
// what counts as a heading line, so they must match MarkdownRenderer's
// syntax extensions. Fences, setext headings and closing `##` sequences are
// handled by the real CommonMark parser instead of a line regex. The one
// transform that changes heading text before ids are stamped, restoring text
// directives, getHeadings applies by hand.
const headingParser = unified().use(remarkParse).use(remarkGfm).use(remarkDirective);

/**
 * Text of a heading as it is slugged: inline markup (`**bold**`, links,
 * inline code) contributes its text, raw HTML/JSX tags contribute nothing,
 * and image alt text is not part of the text content.
 */
function headingText(node: Nodes): string {
  if (node.type === 'html' || node.type === 'image' || node.type === 'imageReference') return '';
  if ('value' in node) return node.value;
  if ('children' in node) return node.children.map(child => headingText(child as Nodes)).join('');
  return '';
}

/**
 * Every heading of an mdast tree with its id, in document order. All depths
 * go through one slugger (dedup across levels, as GitHub does), and
 * wikilink syntax is reduced to its display text first, so the id is the
 * same whether or not a surface resolves wikilinks.
 *
 * This is the single source of heading ids: getHeadings derives the TOC
 * from it, and remarkHeadingIds stamps the same ids onto the rendered
 * headings, so TOC links and page ids match by construction.
 */
function slugHeadingNodes(tree: Root): Array<{ node: MdastHeading; id: string; text: string }> {
  const slugger = new GithubSlugger();
  const result: Array<{ node: MdastHeading; id: string; text: string }> = [];
  const walk = (node: Nodes) => {
    if (node.type === 'heading') {
      const text = stripWikilinkSyntax(headingText(node)).trim();
      result.push({ node, id: slugger.slug(text), text });
      return;
    }
    if ('children' in node) {
      for (const child of node.children) walk(child as Nodes);
    }
  };
  walk(tree);
  return result;
}

/** H2/H3 headings for the TOC (ids from slugHeadingNodes). */
export function getHeadings(content: string): Heading[] {
  const source = normalizeVuepressContainerSyntax(content);
  const tree = headingParser.parse(source);
  // As MarkdownRenderer does first: "## 16:9 video" keeps its ":9".
  restoreTextDirectives(tree, source);
  return slugHeadingNodes(tree)
    .filter(({ node }) => node.depth === 2 || node.depth === 3)
    .map(({ node, id, text }) => ({ id, text, level: node.depth }));
}

/**
 * Remark plugin for MarkdownRenderer: give every Markdown heading the id
 * getHeadings computed for it. Must run before any transformer that changes
 * heading text (wikilinks, alerts, containers). rehypeRawHeadingIds then
 * fills in raw-HTML headings, unique against these ids.
 */
export function remarkHeadingIds(options: { prefix?: string } = {}) {
  const prefix = options.prefix ?? '';
  return (tree: Root) => {
    for (const { node, id } of slugHeadingNodes(tree)) {
      node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id: `${prefix}${id}` } };
    }
  };
}

interface ContentMetrics {
  /** Body with a leading H1 removed (the H1 is rendered as the title instead). */
  contentWithoutH1: string;
  /** Excerpt derived from `contentWithoutH1`. */
  excerpt: string;
  /** H2/H3 headings of the rendered body (`contentWithoutH1`). */
  headings: Heading[];
}

interface ContentMetricsWithCounts extends ContentMetrics {
  readingMinutes: number;
  wordCount: number;
}

/**
 * The shared content-metrics extraction that posts/notes/flows/book-chapters
 * all performed inline: strip a leading H1, derive the excerpt from the
 * stripped body, and collect headings from that same rendered body. Reading-time
 * and word-count are included by default; pass `{ withCounts: false }` to skip
 * them (flows don't surface those metrics). Callers keep their own H1-text
 * capture and `data.excerpt ||` fallback where they need them.
 */
export function extractContentMetrics(content: string, opts?: { withCounts?: true }): ContentMetricsWithCounts;
export function extractContentMetrics(content: string, opts: { withCounts: false }): ContentMetrics;
export function extractContentMetrics(
  content: string,
  opts: { withCounts?: boolean } = {},
): ContentMetrics | ContentMetricsWithCounts {
  const contentWithoutH1 = content.replace(/^\s*#\s+[^\n]+/, '').trim();
  const excerpt = generateExcerpt(contentWithoutH1);
  // Headings come from the body that is actually rendered: the stripped H1
  // is never rendered, so it must not claim a slug dedup slot either.
  const headings = getHeadings(contentWithoutH1);

  if (opts.withCounts === false) {
    return { contentWithoutH1, excerpt, headings };
  }
  return {
    contentWithoutH1,
    excerpt,
    headings,
    readingMinutes: calculateReadingMinutes(contentWithoutH1),
    wordCount: calculateWordCount(contentWithoutH1),
  };
}
