import { siteConfig } from '../../site.config';
import type { PostData } from './content/types';
import { getAllPages, getAllPagesIncludingUnpublished, getAllPosts, getListingPosts, getPageBySlug } from './content/posts';
import { getAllSeries, getSeriesData, getSeriesLandingPosts, isSeriesListed } from './content/series';
import { createKeyedMemo } from './content/cache';
import { pageCount, pageNumbers } from './pagination';
import {
  getPostsBasePath,
  getSeriesCustomPaths,
  getSeriesAutoPaths,
  validateSeriesAutoPaths,
  getPostUrl,
  getSeriesListUrl,
  getReservedRouteSegments,
  getRouteLocales,
  getNonDefaultLocales,
  localizeUrl,
} from './urls';
import { normalizeRoutePath, safeDecodeParam, resolveFromParam, withDevEncodedVariants } from './route-params';

/**
 * The dynamic alias surface — the single owner of how `[slug]`,
 * `[slug]/page/[page]`, `[slug]/[postSlug]`, and the `series/[slug]`
 * redirect aliases resolve. Routes stay thin adapters: their
 * `generateStaticParams` call the *Params providers, and their
 * metadata/page bodies classify the request via the resolve* functions.
 *
 * Strict-build invariant: every collision (a redirectFrom alias shadowing
 * a real route, two series claiming one alias) THROWS at export time —
 * never a silent skip. The throwing logic lives in pure `collect*` cores
 * so tests can exercise collisions with synthetic data.
 */

const POST_PAGE_SIZE = siteConfig.pagination.posts;
const SERIES_PAGE_SIZE = siteConfig.pagination.series;
const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

/**
 * Alias scan domain: the default tree plus every locale tree. Content that
 * migrated into a locale tree (e.g. a Chinese series moving under content/zh/)
 * declares its OLD unprefixed paths in redirectFrom — those alias pages are
 * generated at the unprefixed path and target the entity's locale-aware URL
 * (getPostUrl reads post.locale, so targets localize automatically).
 */
export function postsAcrossTrees(): PostData[] {
  return [getAllPosts(), ...getNonDefaultLocales().map(locale => getAllPosts(locale))].flat();
}

function contentLocalesInScanOrder(): string[] {
  return [DEFAULT_LOCALE, ...getNonDefaultLocales()];
}

// ─── series redirectFrom lookup (absorbed from series-redirects.ts) ──────────

const seriesRedirectMemo = createKeyedMemo<string, { slug: string; data: PostData } | null>();

export function findSeriesByRedirectFrom(path: string): { slug: string; data: PostData } | null {
  const normalizedPath = normalizeRoutePath(path);

  // Memoized: routes ask 2–3 times per request (params, metadata, page body).
  // Scans every locale tree — a migrated series' data carries its locale, so
  // callers can localize the redirect target.
  return seriesRedirectMemo.get(normalizedPath, () => {
    for (const locale of contentLocalesInScanOrder()) {
      for (const seriesSlug of Object.keys(getAllSeries(locale))) {
        const data = getSeriesData(seriesSlug, locale);
        if (data?.redirectFrom?.includes(normalizedPath)) return { slug: seriesSlug, data };
      }
    }

    return null;
  });
}

// ─── pure cores (the throws live here, testable with synthetic data) ─────────

/**
 * Single-segment redirectFrom aliases for `[slug]`. Throws when an alias
 * collides with a reserved slug (static page, listing prefix, reserved
 * route segment) or with an alias already claimed by another post.
 * Mutates `reservedSlugs` so subsequent aliases see earlier claims.
 */
export function collectSingleSegmentAliases(
  posts: Array<Pick<PostData, 'slug' | 'series' | 'redirectFrom'>>,
  reservedSlugs: Set<string>,
): string[] {
  const aliases: string[] = [];
  for (const post of posts) {
    for (const from of post.redirectFrom ?? []) {
      const segments = from.split('/').filter(Boolean);
      if (segments.length !== 1) continue;
      if (from === getPostUrl(post)) continue;
      const alias = segments[0];
      if (reservedSlugs.has(alias)) {
        throw new Error(
          `[amytis] redirectFrom "${from}" in post "${post.slug}" conflicts with an existing top-level route or redirect alias.`
        );
      }
      reservedSlugs.add(alias);
      aliases.push(alias);
    }
  }
  return aliases;
}

/**
 * The old `/series/<alias>` addresses declared by series of every tree, each
 * with the number of pages of the series it leads to. Throws when two series
 * claim one alias, or when it is the address of a series: only those of the
 * default tree are served there. A series' own address is no alias. Twins may
 * both keep an alias from before the translation; the first one given has it.
 */
export function collectSeriesAliases(
  series: Array<{ slug: string; locale: string; totalPages: number; redirectFrom: string[] }>,
): Map<string, number> {
  const seriesBase = getSeriesListUrl().replace(/^\/+|\/+$/g, '');
  const served = new Set(series.filter(s => s.locale === DEFAULT_LOCALE).map(s => s.slug));
  const claimedBy = new Map<string, string>();
  const aliases = new Map<string, number>();

  for (const { slug, locale, totalPages, redirectFrom } of series) {
    for (const from of redirectFrom) {
      const segments = from.split('/').filter(Boolean);
      if (segments.length !== 2 || segments[0] !== seriesBase) continue;
      const alias = segments[1];
      if (locale === DEFAULT_LOCALE && alias === slug) continue;
      if (served.has(alias)) {
        throw new Error(
          `[amytis] series redirectFrom alias "${from}" for "${slug}" (${locale}) conflicts with an existing series slug.`
        );
      }
      const claimant = claimedBy.get(alias);
      if (claimant === slug) continue;
      if (claimant !== undefined) {
        throw new Error(
          `[amytis] series redirectFrom alias "${from}" is claimed by both "${claimant}" and "${slug}".`
        );
      }
      claimedBy.set(alias, slug);
      aliases.set(alias, totalPages);
    }
  }
  return aliases;
}

/** collectSeriesAliases over the content: a series that moved into a locale tree keeps its old unprefixed address. */
function seriesAliases(): Map<string, number> {
  return collectSeriesAliases(contentLocalesInScanOrder().flatMap(locale =>
    Object.entries(getAllSeries(locale)).map(([slug, posts]) => ({
      slug,
      locale,
      totalPages: pageCount(posts.length, SERIES_PAGE_SIZE),
      redirectFrom: getSeriesData(slug, locale)?.redirectFrom ?? [],
    }))));
}

// ─── series at their own prefix ──────────────────────────────────────────────

/**
 * Every series of a tree that is also listed at a top-level prefix:
 * `series.customPaths` ones at their configured path, and under
 * `series.autoPaths` the rest at their own slug. The single enumeration
 * behind the route params, the sitemap and the locale trees.
 */
export function seriesListingPrefixes(locale: string): Array<{ prefix: string; seriesSlug: string }> {
  const customPaths = getSeriesCustomPaths();
  const customValues = new Set(Object.values(customPaths));
  const result: Array<{ prefix: string; seriesSlug: string }> = [];
  for (const seriesSlug of Object.keys(getAllSeries(locale))) {
    const customPath = customPaths[seriesSlug];
    if (customPath) {
      result.push({ prefix: customPath, seriesSlug });
      continue;
    }
    if (!getSeriesAutoPaths()) continue;
    if (customValues.has(seriesSlug)) continue; // collides with another series' custom path value
    result.push({ prefix: seriesSlug, seriesSlug });
  }
  return result;
}

/**
 * Throws if a series slug of this tree collides with a reserved route, a static
 * page or a customPaths prefix. A production build leaves draft series out of
 * getAllSeries, but their published posts are still served under the slug, so
 * the series those posts name count too.
 */
export function validateSeriesPrefixes(locale: string): void {
  const slugs = new Set([
    ...Object.keys(getAllSeries(locale)),
    ...getAllPosts(locale).flatMap(post => post.series ?? []),
  ]);
  validateSeriesAutoPaths([...slugs], [
    ...getAllPagesIncludingUnpublished(locale).map(page => page.slug),
    ...Object.values(getSeriesCustomPaths()),
  ]);
}

// ─── generateStaticParams providers ──────────────────────────────────────────

/** `[slug]`: pages + custom basePath + series custom/auto paths + 1-segment redirectFrom. */
export function topLevelSlugParams(): { slug: string }[] {
  // Slug claims and collision checks include draft pages so a draft reserves
  // its slug identically in dev and production; only published pages render.
  const pages = getAllPagesIncludingUnpublished();

  // Locale codes are reserved URL prefixes (/zh/… is the zh content tree) —
  // a static page claiming one would silently shadow that entire surface.
  const routeLocales = new Set(getRouteLocales());
  for (const page of pages) {
    if (routeLocales.has(page.slug)) {
      throw new Error(
        `[amytis] Static page "${page.slug}" conflicts with the configured locale prefix "/${page.slug}". ` +
        `Locale codes are reserved URL segments — rename the page.`
      );
    }
  }

  const params = getAllPages().map((page) => ({ slug: page.slug }));

  // Add custom posts basePath listing (e.g. /articles)
  const basePath = getPostsBasePath();
  if (basePath !== 'posts') {
    params.push({ slug: basePath });
  }

  // Series listed at a prefix of their own. A customPaths entry is a route of
  // its own accord: it is reserved, and served, even before its series exists.
  const seriesPrefixes = new Set([
    ...Object.values(getSeriesCustomPaths()),
    ...seriesListingPrefixes(DEFAULT_LOCALE).map(({ prefix }) => prefix),
  ]);
  for (const prefix of seriesPrefixes) {
    params.push({ slug: prefix });
  }

  // Single-segment redirectFrom paths (e.g. /old-slug); collisions throw.
  const reservedSlugs = new Set([
    ...pages.map(p => p.slug),
    basePath,
    ...seriesPrefixes,
    ...getReservedRouteSegments(),
  ]);
  for (const alias of collectSingleSegmentAliases(postsAcrossTrees(), reservedSlugs)) {
    params.push({ slug: alias });
  }

  return params;
}

/** `[slug]/page/[page]`: pagination (page 2+) for custom basePath and series listings. */
export function prefixedPageParams(): { slug: string; page: string }[] {
  const params: { slug: string; page: string }[] = [];

  // Custom posts basePath — paginated listing pages (page 2+)
  const basePath = getPostsBasePath();
  if (basePath !== 'posts') {
    for (const page of pageNumbers(getListingPosts().length, POST_PAGE_SIZE)) {
      params.push({ slug: basePath, page: page.toString() });
    }
  }

  // Series at their own prefix — paginated listing (page 2+)
  const allSeries = getAllSeries();
  for (const { prefix, seriesSlug } of seriesListingPrefixes(DEFAULT_LOCALE)) {
    for (const page of pageNumbers(allSeries[seriesSlug].length, SERIES_PAGE_SIZE)) {
      params.push({ slug: prefix, page: page.toString() });
    }
  }

  const expanded = withDevEncodedVariants(params);

  // Placeholder keeps Next.js happy with output: export when no custom paths configured.
  // dynamicParams = false ensures any unrecognised slug/page combo returns 404.
  return expanded.length > 0 ? expanded : [{ slug: '_', page: '2' }];
}

/** `[slug]/[postSlug]`: posts under custom basePath / series paths + 2-segment redirectFrom. */
export function prefixedPostParams(): { slug: string; postSlug: string }[] {
  const params: { slug: string; postSlug: string }[] = [];
  const basePath = getPostsBasePath();
  const allSeries = getAllSeries();
  validateSeriesPrefixes(DEFAULT_LOCALE);

  // Every published post at its own URL. Read from the post, not from the
  // series lists: those leave out a draft series, whose posts are still listed.
  for (const post of getAllPosts()) {
    const [prefix, postSlug] = getPostUrl(post).split('/').filter(Boolean);
    if (prefix !== 'posts') params.push({ slug: prefix, postSlug }); // /posts/<slug> has its own route
    // Under a custom basePath, a series post redirects from there to its series URL.
    if (basePath !== 'posts' && prefix !== basePath) params.push({ slug: basePath, postSlug: post.slug });
  }

  // Posts a series or collection lists from elsewhere: redirects to their own URL.
  for (const { prefix, seriesSlug } of seriesListingPrefixes(DEFAULT_LOCALE)) {
    for (const post of allSeries[seriesSlug]) {
      if (post.series !== seriesSlug) params.push({ slug: prefix, postSlug: post.slug });
    }
  }

  // redirectFrom entries — generate redirect pages for 2-segment old paths
  // (scanning every tree: migrated locale-tree content keeps its old
  // unprefixed paths alive as redirects).
  for (const post of postsAcrossTrees()) {
    for (const from of post.redirectFrom ?? []) {
      const segments = from.split('/').filter(Boolean);
      if (segments.length !== 2) continue;
      const [fromPrefix, fromPostSlug] = segments;
      if (from === getPostUrl(post)) continue;   // skip if this is already the canonical path
      // Skip /posts/* entries when basePath is 'posts' — handled by posts/[slug]/page.tsx instead
      if (fromPrefix === 'posts' && basePath === 'posts') continue;
      params.push({ slug: fromPrefix, postSlug: fromPostSlug });
    }
  }

  const expanded = withDevEncodedVariants(params);

  // Placeholder keeps Next.js happy with output: export when no custom paths configured.
  // dynamicParams = false ensures any unrecognised slug/postSlug combo returns 404.
  return expanded.length > 0 ? expanded : [{ slug: '_', postSlug: '_' }];
}

/** `series/[slug]`: canonical series slugs + redirectFrom aliases (+ dev-encoded variants). */
export function seriesSlugParams(): { slug: string }[] {
  const slugs = [...Object.keys(getAllSeries()), ...seriesAliases().keys()];
  const params = withDevEncodedVariants(slugs.map((slug) => ({ slug })));
  return params.length > 0 ? params : [{ slug: '_' }];
}

/**
 * `series/[slug]/page/[page]`: pagination (page 2+) for series and their
 * aliases. Only the default tree's series: locale trees paginate under their
 * own prefix (locale-routes.ts).
 */
export function seriesPageParams(): { slug: string; page: string }[] {
  const totals = [
    ...Object.entries(getAllSeries()).map(([slug, posts]) => [slug, pageCount(posts.length, SERIES_PAGE_SIZE)] as const),
    ...seriesAliases(),
  ];
  const params: { slug: string; page: string }[] = [];
  for (const [slug, totalPages] of totals) {
    for (let page = 2; page <= totalPages; page++) params.push({ slug, page: page.toString() });
  }

  const expanded = withDevEncodedVariants(params);
  if (expanded.length === 0) return [{ slug: '_', page: '2' }];
  return expanded;
}

// ─── request-time resolution ─────────────────────────────────────────────────

/** Map a `[slug]` / `[slug]/page/[page]` prefix to the series it lists, if any.
 *  The prefix rules (customPaths, autoPaths) are global config; the series
 *  lookup runs against the given locale tree. */
export function resolveSeriesListingPrefix(prefix: string, locale: string = DEFAULT_LOCALE): string | undefined {
  const customPaths = getSeriesCustomPaths();
  return (
    Object.entries(customPaths).find(([, path]) => path === prefix)?.[0] ??
    (getSeriesAutoPaths() && !Object.hasOwn(customPaths, prefix) && isSeriesListed(prefix, locale) ? prefix : undefined)
  );
}

export type TopLevelResolution =
  | { kind: 'postsListing'; basePath: string }
  // `prefix` is the decoded request slug (the custom path, e.g. "weeklies"),
  // which differs from `seriesSlug` when series.customPaths is configured —
  // pagination links must stay on the prefix, not the series slug.
  | { kind: 'seriesListing'; seriesSlug: string; prefix: string }
  | { kind: 'page'; page: PostData }
  | { kind: 'redirect'; post: PostData; to: string }
  | null;

/**
 * Classify a top-level `[slug]` request. Resolution order is load-bearing:
 * custom basePath → series listing → static page → 1-segment redirectFrom
 * (a real page always beats an alias, so aliases can't hijack pages).
 */
export function resolveTopLevelSlug(rawSlug: string): TopLevelResolution {
  const slug = safeDecodeParam(rawSlug);

  const basePath = getPostsBasePath();
  if (slug === basePath && basePath !== 'posts') {
    return { kind: 'postsListing', basePath };
  }

  const seriesSlug = resolveSeriesListingPrefix(slug);
  if (seriesSlug) {
    return { kind: 'seriesListing', seriesSlug, prefix: slug };
  }

  const page = getPageBySlug(slug);
  if (page) {
    return { kind: 'page', page };
  }

  const redirectPost = postsAcrossTrees().find(p => p.redirectFrom?.includes(`/${slug}`));
  if (redirectPost) {
    return { kind: 'redirect', post: redirectPost, to: getPostUrl(redirectPost) };
  }

  return null;
}

export type PrefixedPostResolution =
  | { kind: 'canonical'; post: PostData }
  | { kind: 'redirect'; post: PostData; to: string }
  | null;

/**
 * Resolve a `/<prefix>/<postSlug>` request: the post whose own URL it is, else
 * a redirect to the one it stands for.
 *
 * Slugs may repeat between series (see the carve-out in content/discovery.ts),
 * so a lookup by slug alone can find the wrong post. The surest match goes first:
 * 1. the post whose own URL this is;
 * 2. a post that declares it in redirectFrom;
 * 3. at a series prefix, a post the series or collection lists from elsewhere
 *    (of two with one slug, the one listed first);
 * 4. under the posts basePath, any post of that slug (the newest).
 */
export function resolvePrefixedPost(rawPrefix: string, rawPostSlug: string, locale: string = DEFAULT_LOCALE): PrefixedPostResolution {
  const prefix = safeDecodeParam(rawPrefix);
  // Locale trees serve the same paths under their prefix, and getPostUrl on
  // one of their posts is prefixed too, so both sides compare as they are.
  const pathOf = (postSlug: string) => localizeUrl(`/${prefix}/${postSlug}`, locale);
  const currentPath = pathOf(safeDecodeParam(rawPostSlug));
  const findBySlug = (posts: PostData[], accept: (post: PostData) => boolean = () => true) =>
    resolveFromParam(rawPostSlug, slug => posts.find(p => p.slug === slug && accept(p)) ?? null);

  const allPosts = getAllPosts(locale);
  const seriesSlug = resolveSeriesListingPrefix(prefix, locale);
  const post =
    findBySlug(allPosts, p => getPostUrl(p) === pathOf(p.slug)) ??
    // Aliases live at unprefixed paths only, whichever tree the post is in now.
    (locale === DEFAULT_LOCALE ? postsAcrossTrees().find(p => p.redirectFrom?.includes(currentPath)) : undefined) ??
    (seriesSlug ? findBySlug(getSeriesLandingPosts(seriesSlug, locale)) : null) ??
    (prefix === getPostsBasePath() ? findBySlug(allPosts) : null);
  if (!post) return null;

  const canonicalUrl = getPostUrl(post);
  return canonicalUrl === currentPath
    ? { kind: 'canonical', post }
    : { kind: 'redirect', post, to: canonicalUrl };
}

export type SeriesParamResolution =
  | { kind: 'canonical'; slug: string }
  | { kind: 'alias'; slug: string; canonicalSlug: string; data: PostData };

/** Resolve a `series/[slug]` param: a series at its own address, else a redirectFrom alias. */
export function resolveSeriesParam(rawSlug: string): SeriesParamResolution {
  const slug = safeDecodeParam(rawSlug);
  const redirect = isSeriesListed(slug) ? null : findSeriesByRedirectFrom(`${getSeriesListUrl()}/${slug}`);
  if (redirect) {
    return { kind: 'alias', slug, canonicalSlug: redirect.slug, data: redirect.data };
  }
  return { kind: 'canonical', slug };
}
