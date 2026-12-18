/**
 * Prepend a CDN base URL to a local image path.
 * External URLs (http/https) and special values (text:, data:) are returned as-is.
 */
export function getCdnImageUrl(src: string, cdnBaseUrl: string): string {
  if (!cdnBaseUrl || !src) return src;
  if (src.startsWith('http') || src.startsWith('//')) return src;
  if (src.startsWith('text:') || src.startsWith('data:')) return src;
  const base = cdnBaseUrl.replace(/\/$/, '');
  const path = src.startsWith('/') ? src : `/${src}`;
  return `${base}${path}`;
}

/**
 * Whether a `coverImage` is a real image a page can share: set, and not a
 * `text:` title-card pseudo-image or an unresolved `./` relative path.
 */
export function hasOwnCover(coverImage: string | undefined): coverImage is string {
  return !!coverImage && !coverImage.startsWith('text:') && !coverImage.startsWith('./');
}

/**
 * Certain source formats should bypass next-image-export-optimizer entirely.
 * AVIF currently has an upstream path-generation bug when WEBP output is enabled,
 * and user-supplied WEBP files are often already optimized enough to serve directly.
 */
export function shouldBypassImageOptimization(src: string): boolean {
  if (!src) return false;
  const pathWithoutQuery = src.split('#')[0]?.split('?')[0] ?? src;
  return /\.(avif|webp)$/i.test(pathWithoutQuery);
}

const URL_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

/**
 * An HTML URL attribute (`src`, `poster`, `href`) without the leading and
 * trailing ASCII whitespace browsers strip before parsing it: a pasted
 * `src=" https://x.test/embed "` is the external URL, not a relative path.
 */
export function stripUrlWhitespace(url: string): string {
  return url.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '');
}

/**
 * Collapse `.` / `..` / empty segments of a site path. Returns null when the
 * path climbs above the site root (`/../x`). Dependency-free (no node:path)
 * because components share this module.
 */
function normalizeSitePath(sitePath: string): string | null {
  const segments: string[] = [];
  for (const segment of sitePath.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (segments.length === 0) return null;
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return `/${segments.join('/')}`;
}

/**
 * Raw-HTML elements whose `src` names a co-located file, resolved like an
 * image src: media (`<video>`, `<audio>`, `<source>`, `<track>`) and embedded
 * pages (`<iframe src="./demo.html">`, docs/EMBEDS.md). (A `<source>` inside
 * `<picture>` carries srcset, never src.)
 */
export const MEDIA_SRC_TAGS: ReadonlySet<string> = new Set(['video', 'audio', 'source', 'track', 'iframe']);

/**
 * Public site path ('/posts/my-post/images/x.png') for an image src as
 * authored in content, with any query or fragment kept as written, or null
 * when the src is not a local asset (external URL, data: URI, fragment) or
 * its path escapes its allowed root: a relative path must stay inside the
 * content's asset base, a site-absolute one inside the site. The on-page
 * pipeline resolves the result against public/ and reads the file, so an
 * escaping path would read outside public/ (it skips a result with a query
 * or fragment, which names no file).
 *
 * `slug` is the content's public-relative asset base (e.g. `posts/my-post`,
 * `books/my-book`, `flows/2026/01/15`): `./x.png` and bare `x.png` resolve
 * against it, `/x.png` is already site-absolute. Shared by the on-page image
 * pipeline (rehype-image-metadata), raw-HTML media (rehype-media-paths) and
 * feed rendering so a co-located file resolves to the same URL on every
 * surface.
 */
export function resolveContentImagePath(rawSrc: string, slug?: string): string | null {
  // Browsers strip this whitespace; left on, ` https://…` reads as a relative path.
  const src = stripUrlWhitespace(rawSrc);
  if (!src || src.startsWith('#')) return null;
  // Only the path is normalized. A query or fragment (`?v=2`, `#t=10`, a
  // signed token holding `//` or `../`) is kept verbatim after it.
  const suffixStart = src.search(/[?#]/);
  const suffix = suffixStart === -1 ? '' : src.slice(suffixStart);
  // A browser's URL parser treats `\` as `/` in a path, so the containment
  // check must too (`..\other-post\a.png` would otherwise pass it and still
  // escape).
  const path = (suffixStart === -1 ? src : src.slice(0, suffixStart)).replace(/\\/g, '/');
  // Any URL scheme (case-insensitive: `HTTPS://…`, `data:`, `mailto:`) or a
  // protocol-relative URL is not a local asset. A filename that merely starts
  // with "http" (`http-flow.png`) is.
  if (URL_SCHEME_RE.test(path) || path.startsWith('//')) return null;
  if (path.startsWith('/')) {
    const resolved = normalizeSitePath(path);
    return resolved && resolved + suffix;
  }
  if (!slug) return null;
  const relative = path.startsWith('./') ? path.substring(2) : path;
  const base = normalizeSitePath(`/${slug}`);
  const resolved = normalizeSitePath(`/${slug}/${relative}`);
  if (!base || !resolved || !resolved.startsWith(`${base}/`)) return null;
  return resolved + suffix;
}
