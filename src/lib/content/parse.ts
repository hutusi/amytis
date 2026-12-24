import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { z } from 'zod';
import { siteConfig } from '../../../site.config';
import { normalizeRoutePath } from '../route-params';
import { extractContentMetrics } from '../text-metrics';
import { parseRstDocument, RstParseError } from '../rst';
import { renderRstFile, renderRstFilesBatch, type RenderedRstDocument } from '../rst-renderer';
import { DEFAULT_CATEGORY, type PostData, type CollectionItem, type Heading } from './types';
import { domainDir, treePathFor, readUtf8File } from './io';
import { getSeriesAuthors, getSeriesTitle } from './series-metadata';
import { normalizeCoverImage } from './cover-image';
import { dateField, draftField, tagsField, feedIdField, invalidFrontmatterError } from './schema';

/**
 * Frontmatter validation and file→PostData parsing for Markdown and rST
 * posts. Owns the Python-rST-renderer availability singleton: the test
 * hooks below mutate it, so they must live in the same module that the
 * production paths read it from.
 */

/** `redirectFrom` as the routes generate and look it up, so `/old/` and `old` both work as `/old`. */
const normalizeRedirects = (paths: string[]) => [...new Set(paths.map(normalizeRoutePath))];

const ExternalLinkSchema = z.object({
  name: z.string(),
  url: z.string().url(),
});

const CollectionItemSchema = z.union([
  z.object({
    series: z.string(),
    exclude: z.array(z.string()).optional(),
    label: z.string().optional(),
  }).strict(),
  z.object({
    post: z.string(),
    label: z.string().optional(),
  }).strict(),
]);

export const PostSchema = z.object({
  title: z.string(),
  date: dateField.optional(),
  subtitle: z.string().optional(),
  excerpt: z.string().optional(),
  category: z.string().optional().default(DEFAULT_CATEGORY),
  tags: tagsField,
  authors: z.array(z.string()).optional(),
  author: z.string().optional(),
  layout: z.string().optional().default('post'),
  series: z.string().optional(),
  coverImage: z.string().optional(),
  sort: z.enum(['date-desc', 'date-asc', 'manual']).optional().default('date-desc'),
  posts: z.array(z.string()).optional(),
  type: z.literal('collection').optional(),
  items: z.array(CollectionItemSchema).optional(),
  featured: z.boolean().optional().default(false),
  pinned: z.boolean().optional().default(false),
  draft: draftField,
  latex: z.boolean().optional().default(false),
  toc: z.boolean().optional().default(true),
  commentable: z.boolean().optional(),
  externalLinks: z.array(ExternalLinkSchema).optional().default([]),
  redirectFrom: z.array(z.string()).optional().default([]).transform(normalizeRedirects),
  feedId: feedIdField,
}).superRefine((data, ctx) => {
  if (data.type === 'collection' && (!data.items || data.items.length === 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['items'],
      message: 'Collections require at least one item.',
    });
  }
  if (data.type !== 'collection' && data.items) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['items'],
      message: '`items` is only valid when `type` is "collection".',
    });
  }
});

/**
 * Shared author-resolution chain for posts: an explicit `authors` array wins
 * (including an explicitly-empty one — `authors: []` means "no byline"),
 * then a single `author` string, then the series' authors when the post
 * belongs to one, then the site-wide default
 * (`siteConfig.posts.authors.default`). Callers whose source format treats a
 * present-but-empty authors list as "not specified" (rST) must normalize it
 * to `undefined` before calling.
 */
function resolveContentAuthors(
  frontmatter: { authors?: string[]; author?: string },
  seriesSlug: string | undefined,
  locale: string,
): string[] {
  if (frontmatter.authors) return frontmatter.authors;
  if (frontmatter.author) return [frontmatter.author];
  if (seriesSlug) {
    const seriesAuthors = getSeriesAuthors(seriesSlug, locale);
    if (seriesAuthors) return seriesAuthors;
  }
  return siteConfig.posts?.authors?.default ?? [];
}

/** Public-asset prefix for a locale tree: '' for the default, 'zh/' for content/zh/. */
function localeAssetPrefix(locale: string): string {
  return locale === siteConfig.i18n.defaultLocale ? '' : `${locale}/`;
}

let pythonRstRendererAvailable: boolean | null = null;

const PYTHON_RUNTIME_UNAVAILABLE_PATTERN = /docutils|No module named|python(?:3)? .*not found|interpreter not found|ENOENT.*python/i;

function isPythonRuntimeUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.message.includes('__RST_FALLBACK__')) return true;
  if (error.message.includes('rST file not found')) return false;
  return PYTHON_RUNTIME_UNAVAILABLE_PATTERN.test(error.message);
}

function getRstImageBaseSlug(fullPath: string, slug: string, locale: string): string {
  const isRootFlatPost = path.basename(fullPath) !== 'index.rst' &&
    path.dirname(fullPath) === domainDir('posts', locale);
  const prefix = localeAssetPrefix(locale);
  return isRootFlatPost ? `${prefix}posts` : `${prefix}posts/${slug}`;
}

function isSeriesIndexRst(fullPath: string, slug: string, seriesName?: string): boolean {
  return Boolean(
    seriesName &&
    slug === seriesName &&
    (path.basename(fullPath) === 'index.rst' || path.basename(fullPath) === 'README.rst')
  );
}

function slugFromRstToctreeTarget(target: string): string | null {
  const trimmed = target.trim();
  if (!trimmed || trimmed.startsWith(':')) return null;
  if (/^[a-z]+:\/\//i.test(trimmed) || trimmed.startsWith('/')) return null;

  const withoutAnchor = trimmed.split('#')[0]?.split('?')[0]?.trim();
  if (!withoutAnchor) return null;

  const normalized = withoutAnchor.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  if (!normalized || normalized.startsWith('../')) return null;

  const withoutExt = normalized.replace(/\.rst$/i, '');
  const parts = withoutExt.split('/').filter(Boolean);
  if (parts.length === 0) return null;

  const last = parts[parts.length - 1];
  if (last === 'index' || last === 'README') {
    return parts.length > 1 ? parts[parts.length - 2] : null;
  }

  return last;
}

function extractRstToctreePosts(source: string): string[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const posts: string[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*\.\.\s+toctree::\s*$/.test(lines[i])) continue;

    i++;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }
      if (!/^\s+/.test(line)) {
        i--;
        break;
      }

      const trimmed = line.trim();
      if (!trimmed.startsWith(':')) {
        const slug = slugFromRstToctreeTarget(trimmed);
        if (slug && !seen.has(slug)) {
          seen.add(slug);
          posts.push(slug);
        }
      }
      i++;
    }
  }

  return posts;
}

function shouldUsePythonRstRenderer(): boolean {
  if (process.env.AMYTIS_ENABLE_PYTHON_RST === '1') return true;
  if (process.env.AMYTIS_ENABLE_PYTHON_RST === '0') return false;
  return process.env.NODE_ENV !== 'test';
}

export function parseMarkdownFile(
  fullPath: string,
  slug: string,
  dateFromFileName?: string,
  seriesName?: string,
  locale: string = siteConfig.i18n.defaultLocale,
): PostData {
  const fileContents = readUtf8File(fullPath);
  const { data: rawData, content } = matter(fileContents);
  // Flat files directly in the tree's posts/ dir share the posts root public
  // directory for images. Folder-based posts and series posts each have their
  // own public subdirectory. Non-default trees prefix their locale (public/zh/…).
  const isRootFlatPost = path.basename(fullPath) !== 'index.mdx' &&
    path.basename(fullPath) !== 'index.md' &&
    path.dirname(fullPath) === domainDir('posts', locale);
  const assetPrefix = localeAssetPrefix(locale);
  const imageBaseSlug = isRootFlatPost ? `${assetPrefix}posts` : `${assetPrefix}posts/${slug}`;

  const parsed = PostSchema.safeParse(rawData);
  if (!parsed.success) {
    throw invalidFrontmatterError('frontmatter', fullPath, parsed.error);
  }
  const data = parsed.data;

  const { contentWithoutH1, excerpt: derivedExcerpt, headings, readingMinutes, wordCount } =
    extractContentMetrics(content);

  const effectiveSeriesSlug = data.series || seriesName;
  const authors = resolveContentAuthors(data, effectiveSeriesSlug, locale);

  const excerpt = data.excerpt || derivedExcerpt;

  let date = data.date;
  if (!date && dateFromFileName) date = dateFromFileName;
  if (!date) date = fs.statSync(fullPath).mtime.toISOString().split('T')[0];

  const coverImage = normalizeCoverImage(data.coverImage, `/${imageBaseSlug}`);

  return {
    slug,
    title: data.title,
    subtitle: data.subtitle,
    date,
    excerpt,
    category: data.category,
    tags: data.tags,
    authors,
    layout: data.layout,
    series: effectiveSeriesSlug,
    seriesTitle: effectiveSeriesSlug ? getSeriesTitle(effectiveSeriesSlug, locale) : undefined,
    coverImage,
    sort: data.sort,
    posts: data.posts,
    featured: data.featured,
    pinned: data.pinned,
    draft: data.draft,
    latex: data.latex,
    toc: data.toc,
    commentable: data.commentable,
    type: data.type,
    items: data.items as CollectionItem[] | undefined,
    externalLinks: data.externalLinks,
    redirectFrom: data.redirectFrom,
    feedId: data.feedId,
    readingMinutes,
    wordCount,
    content: contentWithoutH1,
    headings,
    imageBaseSlug,
    sourceFormat: 'markdown',
    locale,
    treePath: treePathFor(fullPath, locale),
  };
}

export function parseMarkdownFileForTests(
  fullPath: string,
  slug: string,
  dateFromFileName?: string,
  seriesName?: string,
  locale?: string,
): PostData {
  return parseMarkdownFile(fullPath, slug, dateFromFileName, seriesName, locale);
}

export function parseRstFile(
  fullPath: string,
  slug: string,
  dateFromFileName?: string,
  seriesName?: string,
  preRendered?: RenderedRstDocument,
  locale: string = siteConfig.i18n.defaultLocale,
): PostData {
  try {
    const imageBaseSlug = getRstImageBaseSlug(fullPath, slug, locale);
    const fileContents = readUtf8File(fullPath);

    let parsedTitle: string;
    let parsedBody: string;
    let parsedText: string | undefined;
    let parsedHeadings: Heading[];
    let parsedExcerpt: string;
    let parsedReadingMinutes: number;
    let parsedWordCount: number;
    let parsedHtml: string | undefined;
    let data: ReturnType<typeof parseRstDocument>['metadata'];
    try {
      if (preRendered) {
        const rendered = preRendered;
        parsedTitle = rendered.title;
        parsedBody = rendered.text;
        parsedText = rendered.text;
        parsedHeadings = rendered.headings;
        parsedExcerpt = rendered.excerpt;
        parsedReadingMinutes = rendered.readingMinutes;
        parsedWordCount = rendered.wordCount;
        parsedHtml = rendered.html;
        data = rendered.metadata;
      } else if (shouldUsePythonRstRenderer() && pythonRstRendererAvailable !== false) {
        const rendered = renderRstFile(fullPath, imageBaseSlug);
        pythonRstRendererAvailable = true;
        parsedTitle = rendered.title;
        parsedBody = rendered.text;
        parsedText = rendered.text;
        parsedHeadings = rendered.headings;
        parsedExcerpt = rendered.excerpt;
        parsedReadingMinutes = rendered.readingMinutes;
        parsedWordCount = rendered.wordCount;
        parsedHtml = rendered.html;
        data = rendered.metadata;
      } else {
        throw new Error('__RST_FALLBACK__');
      }
    } catch (error) {
      if (!isPythonRuntimeUnavailable(error)) {
        throw error;
      }
      if (pythonRstRendererAvailable !== false) {
        pythonRstRendererAvailable = false;
      }
      const parsed = parseRstDocument(fileContents);
      parsedTitle = parsed.title;
      parsedBody = parsed.body;
      parsedHeadings = parsed.headings;
      parsedExcerpt = parsed.excerpt;
      parsedReadingMinutes = parsed.readingMinutes;
      parsedWordCount = parsed.wordCount;
      data = parsed.metadata;
    }

    const effectiveSeriesSlug = data.series || seriesName;
    // rST can surface an empty `:authors:` field as []; historically that
    // means "not specified" here (unlike Markdown), so normalize it away
    // before resolving.
    const authors = resolveContentAuthors(
      {
        authors: data.authors && data.authors.length > 0 ? data.authors : undefined,
        author: data.author,
      },
      effectiveSeriesSlug,
      locale,
    );

    let date = data.date;
    if (!date && dateFromFileName) date = dateFromFileName;
    if (!date) date = fs.statSync(fullPath).mtime.toISOString().split('T')[0];

    const coverImage = normalizeCoverImage(data.coverImage, `/${imageBaseSlug}`);
    const toctreePosts = isSeriesIndexRst(fullPath, slug, seriesName)
      ? extractRstToctreePosts(fileContents)
      : [];
    const seriesPosts = data.posts && data.posts.length > 0
      ? data.posts
      : ((data.sort === undefined || data.sort === 'manual') && toctreePosts.length > 0 ? toctreePosts : undefined);
    const sort = data.sort ?? (seriesPosts ? 'manual' : 'date-desc');

    return {
      slug,
      title: parsedTitle,
      subtitle: data.subtitle,
      date,
      excerpt: data.excerpt || parsedExcerpt,
      category: data.category ?? DEFAULT_CATEGORY,
      tags: data.tags ?? [],
      authors,
      layout: data.layout ?? 'post',
      series: effectiveSeriesSlug,
      seriesTitle: effectiveSeriesSlug ? getSeriesTitle(effectiveSeriesSlug, locale) : undefined,
      coverImage,
      sort,
      posts: seriesPosts,
      type: data.type,
      featured: data.featured ?? false,
      pinned: data.pinned ?? false,
      draft: data.draft ?? false,
      latex: data.latex ?? false,
      toc: data.toc ?? true,
      commentable: data.commentable,
      redirectFrom: normalizeRedirects(data.redirectFrom ?? []),
      feedId: data.feedId,
      readingMinutes: parsedReadingMinutes,
      wordCount: parsedWordCount,
      content: parsedBody,
      renderedHtml: parsedHtml,
      plainText: parsedText,
      headings: parsedHeadings,
      imageBaseSlug,
      sourceFormat: 'rst',
      locale,
      treePath: treePathFor(fullPath, locale),
    };
  } catch (error) {
    if (error instanceof RstParseError) {
      throw new RstParseError(`${error.message} (${fullPath})`);
    }
    throw error;
  }
}

export function parseRstFileForTests(
  fullPath: string,
  slug: string,
  dateFromFileName?: string,
  seriesName?: string,
  preRendered?: RenderedRstDocument,
  locale?: string,
): PostData {
  return parseRstFile(fullPath, slug, dateFromFileName, seriesName, preRendered, locale);
}

export interface RstPostEntry {
  fullPath: string;
  slug: string;
  dateFromFileName?: string;
  seriesSlug?: string;
  /** Locale tree the entry came from; absent means the default locale. */
  locale?: string;
}

/**
 * Parse a batch of rST posts, batching the Python renderer invocation
 * (one process for N files instead of N processes). Falls back to the JS
 * parser per-file when the Python runtime is unavailable.
 */
export function parseRstPostEntries(entries: RstPostEntry[]): PostData[] {
  if (entries.length === 0) return [];

  let batchRenderedByFile: Map<string, RenderedRstDocument> | null = null;

  if (shouldUsePythonRstRenderer() && pythonRstRendererAvailable !== false) {
    try {
      batchRenderedByFile = renderRstFilesBatch(
        entries.map(entry => ({
          file: entry.fullPath,
          imageBaseSlug: getRstImageBaseSlug(entry.fullPath, entry.slug, entry.locale ?? siteConfig.i18n.defaultLocale),
        }))
      );
      pythonRstRendererAvailable = true;
    } catch (error) {
      if (isPythonRuntimeUnavailable(error)) {
        pythonRstRendererAvailable = false;
      } else {
        throw error;
      }
    }
  }

  return entries.map(entry =>
    parseRstFile(
      entry.fullPath,
      entry.slug,
      entry.dateFromFileName,
      entry.seriesSlug,
      batchRenderedByFile?.get(entry.fullPath),
      entry.locale,
    )
  );
}

export function resetPythonRstRendererAvailabilityForTests(value: boolean | null = null): void {
  pythonRstRendererAvailable = value;
}

export function getPythonRstRendererAvailabilityForTests(): boolean | null {
  return pythonRstRendererAvailable;
}
