import sizeOf from 'image-size';
import path from 'path';
import fs from 'fs';
import { resolveContentImagePath } from './image-utils';

export interface ImageSize {
  width: number;
  height: number;
}

// A production build measures each file once: the site's default share image
// is asked for on every page that falls back to it. Dev re-reads, so a
// replaced image shows its new size.
const measured = process.env.NODE_ENV === 'production' ? new Map<string, ImageSize | undefined>() : undefined;

/**
 * The size an image displays at. EXIF orientations 5–8 turn a JPEG a quarter
 * turn, so it shows with width and height swapped: browsers apply the tag,
 * and next-image-export-optimizer bakes it into its variants (sharp
 * `rotate()`). image-size reports the stored size and the orientation apart.
 */
export function measureImageBuffer(buffer: Uint8Array): ImageSize | undefined {
  try {
    const { width, height, orientation } = sizeOf(buffer);
    if (!width || !height) return undefined;
    return orientation && orientation >= 5 && orientation <= 8 ? { width: height, height: width } : { width, height };
  } catch {
    return undefined;
  }
}

function readSize(file: string): ImageSize | undefined {
  try {
    if (!fs.existsSync(/* turbopackIgnore: true */ file)) return undefined;
    return measureImageBuffer(fs.readFileSync(/* turbopackIgnore: true */ file));
  } catch {
    return undefined;
  }
}

export interface MeasureOptions {
  /**
   * Measure a src with a query or fragment by its path. Set it for a URL
   * served from this site, where a static host serves the same file whatever
   * the query (`?v=2` cache-busting). Leave it off where a CDN may serve the
   * image: there a query can be a transform (`?w=800`) that changes the size.
   */
  ignoreQuery?: boolean;
}

/**
 * The display size of a site-path image (`/images/x.jpg`), read from its
 * file in public/. Undefined when there is no local file to read: an
 * external or protocol-relative URL, a `text:` cover, a path escaping the
 * site, a missing or unreadable file, or (without `ignoreQuery`) a path with
 * a query or fragment. It never fetches over the network, so offline builds
 * stay offline, and an image that lives only on a CDN has no size.
 *
 * Shared by the on-page image pipeline (rehype-image-metadata) and share-image
 * metadata, so both measure the same file the same way. Server-only: it reads
 * the disk, so it must stay out of image-utils.ts, which components import.
 */
export function measurePublicImage(sitePath: string | undefined, { ignoreQuery = false }: MeasureOptions = {}): ImageSize | undefined {
  if (!sitePath) return undefined;
  const resolved = resolveContentImagePath(sitePath);
  if (!resolved) return undefined;
  // resolveContentImagePath normalizes only the path and keeps a query or
  // fragment verbatim after it, so cutting there leaves a safe file path.
  const suffixStart = resolved.search(/[?#]/);
  if (suffixStart !== -1 && !ignoreQuery) return undefined;
  const publicPath = suffixStart === -1 ? resolved : resolved.slice(0, suffixStart);
  if (measured?.has(publicPath)) return measured.get(publicPath);
  // path.resolve rather than an explicit process.cwd(), which triggers broad
  // file-tracing matches.
  const size = readSize(path.resolve('public', publicPath.substring(1)));
  measured?.set(publicPath, size);
  return size;
}
