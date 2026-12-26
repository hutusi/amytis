import fs from 'fs';
import { siteConfig } from '../../../site.config';
import { getPostUrl, getFlowUrl, getNoteUrl, getSeriesUrl, localizeUrl } from '../urls';
import { isFeatureEnabled } from '../features';
import { findWikilinks, type WikilinkDocument } from '../wikilinks';
import { domainDir } from './io';
import { createMemo, createProdKeyedMemo } from './cache';
import { getAllPosts, getPostsWithLocaleOriginals } from './posts';
import { getAllFlows } from './flows';
import { getAllNotes, getNotesWithLocaleOriginals } from './notes';
import { getSeriesData, isSeriesListed } from './series';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

/**
 * Cross-content discovery: the tag aggregate, the wikilink slug registry,
 * and the backlink index. Everything here spans posts + flows + notes
 * (+ series), which is why it sits at the top of the content dependency
 * chain rather than inside any single domain module.
 */

const allTagsMemo = createMemo<Record<string, number>>();

export function getAllTags(): Record<string, number> {
  return allTagsMemo.get(() => {
    const allPosts = getPostsWithLocaleOriginals();
    const allFlows = getAllFlows();
    const allNotes = getNotesWithLocaleOriginals();

    // counts keyed by lowercase for deduplication; display preserves first-seen casing
    const counts: Record<string, number> = {};
    const display: Record<string, string> = {};

    const addTags = (tags: string[]) => {
      // seen is per-document: prevents a single post with both "React" and
      // "react" in its tags from being counted twice.
      const seen = new Set<string>();
      for (const tag of tags) {
        const key = tag.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        // First-seen casing wins globally. If post A uses "React" and post B
        // uses "react", the display form will be whichever was processed first
        // (typically alphabetical by filename). Authors should use consistent
        // casing in frontmatter to avoid ambiguity.
        if (!display[key]) display[key] = tag;
        counts[key] = (counts[key] || 0) + 1;
      }
    };

    allPosts.forEach((post) => { addTags(post.tags); });
    // Notes and flows belong to the `flow` feature. When it's disabled their
    // routes 404, so their tags must not seed tag pages/sitemap entries either.
    if (isFeatureEnabled('flow')) {
      allFlows.forEach((flow) => { addTags(flow.tags); });
      allNotes.forEach((note) => { addTags(note.tags); });
    }

    // Return with original-casing display form as key so consumers can show it correctly.
    // Callers that use the key as a URL slug must call key.toLowerCase().
    const result: Record<string, number> = {};
    for (const [key, count] of Object.entries(counts)) {
      result[display[key]] = count;
    }
    return result;
  });
}

// ─── Slug Registry ───────────────────────────────────────────────────────────

export interface SlugRegistryEntry {
  url: string;
  type: 'post' | 'note' | 'flow' | 'series';
  title: string;
  /** Shown in the link's preview. */
  excerpt?: string;
}

const slugRegistryMemo = createProdKeyedMemo<string, Map<string, SlugRegistryEntry>>();

/**
 * Wikilink target registry. For a non-default locale, the locale tree is
 * OVERLAID on the default registry — [[slug]] in zh content resolves
 * locale-first and falls back to the default tree. Twins legitimately share
 * slugs, so cross-tree "collisions" are expected and never throw; the
 * uniqueness throws below apply within one tree.
 */
export function buildSlugRegistry(locale: string = DEFAULT_LOCALE): Map<string, SlugRegistryEntry> {
  // Prod-only memo: dev rebuilds per call so HMR sees fresh wikilink targets.
  return slugRegistryMemo.get(locale, () => {
    if (locale === DEFAULT_LOCALE) return computeTreeRegistry(DEFAULT_LOCALE);
    return new Map([...buildSlugRegistry(DEFAULT_LOCALE), ...computeTreeRegistry(locale)]);
  });
}

function computeTreeRegistry(locale: string): Map<string, SlugRegistryEntry> {
    const map = new Map<string, SlugRegistryEntry>();
    // Notes and flows belong to the `flow` feature, series pages to `series`:
    // when a feature is off its pages aren't built, so [[links]] must not
    // resolve to them. Posts register either way.
    const flowEnabled = isFeatureEnabled('flow');

    // Posts throw on canonical-URL collisions, not bare-slug ones: a
    // duplicate slug is legal when series prefixes (autoPaths/customPaths)
    // give the posts distinct URLs — the rST toctree fixtures rely on this.
    // Two posts resolving to the SAME URL is a bug under every config
    // (e.g. duplicate slugs with series prefixes disabled). Bare-slug
    // wikilink targets stay last-wins for same-slug series children — a
    // known ambiguity, [[slug]] has no qualified form to prefer.
    const postUrlOwners = new Map<string, string>();
    getAllPosts(locale).forEach(p => {
      const url = getPostUrl(p);
      if (postUrlOwners.has(url)) {
        throw new Error(
          `[amytis] Two posts resolve to the same URL "${url}". Rename one of them, ` +
          `or adjust series.autoPaths/customPaths so every post has a unique canonical URL.`
        );
      }
      postUrlOwners.set(url, p.slug);
      map.set(p.slug, { url, type: 'post', title: p.title, excerpt: p.excerpt });
    });

    // Flows have no locale trees (deferred) — only the default registry sees them.
    if (flowEnabled && locale === DEFAULT_LOCALE) {
      getAllFlows().forEach(f => {
        const existing = map.get(f.slug);
        if (existing) {
          // Reachable via a day with both DD.md and DD/index.md — the walk
          // yields two flows with the same date slug.
          throw new Error(
            `[amytis] Flow slug "${f.slug}" collides with an existing ${existing.type} of the same slug. ` +
            `Slugs must be unique across posts, flows, notes, and series so wikilinks resolve unambiguously.`
          );
        }
        map.set(f.slug, { url: getFlowUrl(f.slug), type: 'flow', title: f.title, excerpt: f.excerpt });
      });
    }

    (flowEnabled ? getAllNotes(locale) : []).forEach(n => {
      // Slugs and aliases must be unique across all content so a wikilink
      // [[target]] resolves unambiguously. A collision is a build-time error,
      // not a silent overwrite (strict-build invariant).
      const existing = map.get(n.slug);
      if (existing) {
        throw new Error(
          `[amytis] Note slug "${n.slug}" collides with an existing ${existing.type} of the same slug. ` +
          `Slugs must be unique across posts, flows, notes, and series so wikilinks resolve unambiguously.`
        );
      }
      map.set(n.slug, { url: localizeUrl(getNoteUrl(n.slug), locale), type: 'note', title: n.title, excerpt: n.excerpt });
      n.aliases.forEach(a => {
        const existingAlias = map.get(a);
        if (existingAlias) {
          throw new Error(
            `[amytis] Note alias "${a}" (→ "${n.slug}") collides with an existing ${existingAlias.type}. ` +
            `Aliases must be unique across all content so wikilinks resolve unambiguously.`
          );
        }
        map.set(a, { url: localizeUrl(getNoteUrl(n.slug), locale), type: 'note', title: n.title, excerpt: n.excerpt });
      });
    });

    const localeSeriesDir = domainDir('series', locale);
    if (isFeatureEnabled('series') && fs.existsSync(localeSeriesDir)) {
      fs.readdirSync(localeSeriesDir, { withFileTypes: true }).forEach(entry => {
        if (!entry.isDirectory()) return;
        const slug = entry.name;
        const seriesData = getSeriesData(slug, locale);
        const listed = isSeriesListed(slug, locale);
        if (!seriesData && !listed) return; // a leftover folder, not a series
        // Same uniqueness contract as notes: a series slug must not collide
        // with an existing post / flow / note / alias, or wikilinks become
        // ambiguous (strict-build invariant).
        const existing = map.get(slug);
        if (existing) {
          throw new Error(
            `[amytis] Series slug "${slug}" collides with an existing ${existing.type} of the same slug. ` +
            `Slugs must be unique across posts, flows, notes, and series so wikilinks resolve unambiguously.`
          );
        }
        if (!listed) return; // a draft claims its slug, but has no page to link to
        map.set(slug, {
          url: localizeUrl(getSeriesUrl(slug), locale),
          type: 'series',
          title: seriesData?.title || slug,
          excerpt: seriesData?.excerpt,
        });
      });
    }

    return map;
}

// ─── Backlink Index ──────────────────────────────────────────────────────────

export interface BacklinkSource {
  slug: string;
  title: string;
  type: 'post' | 'note' | 'flow' | 'series';
  url: string;
  context: string;
}

// How much text a quote keeps around its link. In front it is a width, where a
// Chinese character counts as two letters: the note sidebar shows two lines,
// some 90 letters wide, and with more in front the link itself is out of sight.
const QUOTE_BEFORE = 40;
const QUOTE_AFTER = 120;

/** As much of the end of `text` as fits in `width`. From U+2E80 up characters are taken as wide, as on share cards. */
function endWithin(text: string, width: number): string {
  let start = text.length;
  for (const char of [...text.slice(-width)].reverse()) {
    width -= char.codePointAt(0)! >= 0x2e80 ? 2 : 1;
    if (width < 0) break;
    start -= char.length;
  }
  return text.slice(start);
}

function extractWikilinkContext(text: string, matchStart: number, matchEnd: number): string {
  let before = endWithin(text.slice(0, matchStart), QUOTE_BEFORE);
  // Drop a word that was cut in two. Chinese has no spaces to end one at, so
  // there it would take the sentence.
  if (before.length < matchStart) before = before.replace(/^[^\s.!?\u2e80-\uffff]{1,30}/, '');

  const end = Math.min(text.length, matchEnd + QUOTE_AFTER);
  let rest = text.slice(matchStart, end);
  if (end < text.length) rest = rest.replace(/[^\s.!?]{1,30}$/, '');

  return (before + rest).trim().slice(0, 200);
}

/** A document that may link to others: what identifies it as a source, and its body. */
type BacklinkDocument = WikilinkDocument & Omit<BacklinkSource, 'context'>;

/**
 * Who links to each page, by the page's URL. The registry decides which page
 * a link opens, as it does for the rendered link: aliases reach their note,
 * and of posts that share a slug only the one [[slug]] opens gets the
 * backlink. It also gives the title a quoted link reads as. Pure; exported
 * for tests.
 */
export function indexBacklinks(
  documents: BacklinkDocument[],
  registry: ReadonlyMap<string, Pick<SlugRegistryEntry, 'url' | 'title'>>,
): Map<string, BacklinkSource[]> {
  const index = new Map<string, BacklinkSource[]>();
  for (const document of documents) {
    const { slug, title, type, url } = document;
    const { text, links } = findWikilinks(document, registry);
    for (const { target, start, end } of links) {
      const targetUrl = registry.get(target)?.url;
      if (!targetUrl || targetUrl === url) continue; // broken link, or to itself
      let sources = index.get(targetUrl);
      if (!sources) {
        sources = [];
        index.set(targetUrl, sources);
      }
      // One entry per source page, however often it links.
      if (sources.some(existing => existing.url === url)) continue;
      sources.push({ slug, title, type, url, context: extractWikilinkContext(text, start, end) });
    }
  }
  return index;
}

function buildBacklinkIndex(locale: string): Map<string, BacklinkSource[]> {
  const registry = buildSlugRegistry(locale);
  const posts: BacklinkDocument[] = getAllPosts(locale).map(p => ({ ...p, type: 'post', url: getPostUrl(p) }));
  // A note or flow is only a backlink when its page is built (the `flow` feature).
  if (!isFeatureEnabled('flow')) return indexBacklinks(posts, registry);

  const notes = getAllNotes(locale);
  const flows = locale === DEFAULT_LOCALE ? getAllFlows() : [];
  return indexBacklinks(
    [
      ...posts,
      ...notes.map(n => ({ ...n, type: 'note' as const, url: localizeUrl(getNoteUrl(n.slug), locale) })),
      ...flows.map(f => ({ ...f, type: 'flow' as const, url: getFlowUrl(f.slug) })),
    ],
    registry,
  );
}

const backlinkIndexMemo = createProdKeyedMemo<string, Map<string, BacklinkSource[]>>();

/**
 * Who links to the page at this URL (getPostUrl & co., with its locale
 * prefix), from the same locale tree. Not by slug: two posts may share one.
 */
export function getBacklinks(pageUrl: string, locale: string = DEFAULT_LOCALE): BacklinkSource[] {
  return backlinkIndex(locale).get(pageUrl) ?? [];
}

function backlinkIndex(locale: string): Map<string, BacklinkSource[]> {
  // Prod-only memo: dev rebuilds per call so HMR sees fresh wikilinks.
  return backlinkIndexMemo.get(locale, () => buildBacklinkIndex(locale));
}

// ─── Connections ─────────────────────────────────────────────────────────────

export type ConnectedPage = Pick<SlugRegistryEntry, 'url' | 'type' | 'title'>;

export interface PageConnections {
  /** Every page linked to or from this one, closest first (see findConnections). */
  pages: ConnectedPage[];
  /** Pairs of them that link to each other, as positions in `pages`. */
  links: [number, number][];
}

/**
 * The pages one link away from a page, and the links among them. Pages linked
 * both ways come first, then those the page links to, then those that link to
 * it: a short list keeps what the backlinks below it don't say already.
 * Without `incoming`, only the page's own links count. Pure; exported for tests.
 */
export function findConnections(
  pageUrl: string,
  index: ReadonlyMap<string, BacklinkSource[]>,
  registry: ReadonlyMap<string, ConnectedPage>,
  incoming = true,
): PageConnections {
  const linksTo = (from: string, to: string) => index.get(to)?.some(source => source.url === from) ?? false;

  const targets = new Set([...index.keys()].filter(url => linksTo(pageUrl, url)));
  const outgoing = new Map<string, ConnectedPage>();
  for (const { url, type, title } of registry.values()) {
    if (targets.has(url)) outgoing.set(url, { url, type, title }); // once, however many aliases it has
  }
  const sources = incoming ? index.get(pageUrl) ?? [] : [];
  const mutual = sources.filter(source => outgoing.has(source.url));
  const pages = [...new Map([...mutual, ...outgoing.values(), ...sources].map(({ url, type, title }) => [url, { url, type, title }])).values()];

  const links: [number, number][] = [];
  pages.forEach((a, i) => pages.slice(i + 1).forEach((b, j) => {
    if (linksTo(a.url, b.url) || linksTo(b.url, a.url)) links.push([i, i + 1 + j]);
  }));
  return { pages, links };
}

/**
 * What the graph on a note's page shows. `incoming: false` for a note that
 * hides its backlinks: the graph must not give them away.
 */
export function getConnections(pageUrl: string, locale: string = DEFAULT_LOCALE, { incoming = true } = {}): PageConnections {
  return findConnections(pageUrl, backlinkIndex(locale), buildSlugRegistry(locale), incoming);
}
