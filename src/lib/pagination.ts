/**
 * Shared pagination math for paginated listing routes.
 *
 * Deliberately small: `generateStaticParams` / `generateMetadata` / page
 * components stay literal exports in each route file (Next.js statically
 * analyzes them; a route factory would fight the framework). Routes call
 * these helpers for the math and keep their own rendering.
 */

export interface PageSlice<T> {
  items: T[];
  page: number;
  /** Clamped to >= 1 so page 1 of an empty listing is still a valid (empty) page. */
  totalPages: number;
  /** Index of the first item on this page (for numbered catalogs). */
  start: number;
}

function assertValidPageSize(pageSize: number): void {
  // Page sizes come from site.config.ts — a zero/negative/fractional value is
  // misconfiguration and must fail the build loudly (strict-build principle),
  // not produce Infinity page counts.
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new Error(`[amytis] Invalid pagination page size: ${pageSize}. Check site.config.ts pagination settings.`);
  }
}

/** How many pages `count` items fill; 1 for none, since page 1 always exists. */
export function pageCount(count: number, pageSize: number): number {
  assertValidPageSize(pageSize);
  return Math.max(1, Math.ceil(count / pageSize));
}

/**
 * The pages after the first, 2..N: the ones served under `/page/<n>`. Pass the
 * length of the list the page body slices, or the two disagree on the last page.
 */
export function pageNumbers(count: number, pageSize: number): number[] {
  return Array.from({ length: pageCount(count, pageSize) - 1 }, (_, i) => i + 2);
}

/** Slice one page out of a full list. Returns null for invalid/out-of-range pages → notFound(). */
export function paginate<T>(all: T[], page: number, pageSize: number): PageSlice<T> | null {
  const totalPages = pageCount(all.length, pageSize);
  if (!Number.isInteger(page) || page < 1) return null;
  if (page > totalPages) return null;
  const start = (page - 1) * pageSize;
  return { items: all.slice(start, start + pageSize), page, totalPages, start };
}

/**
 * Page 1 of a listing — always valid (an empty listing is a valid empty
 * first page), so callers don't need a null check that can never fire.
 */
export function firstPage<T>(all: T[], pageSize: number): PageSlice<T> {
  return paginate(all, 1, pageSize) as PageSlice<T>;
}

/**
 * Static params for a `page/[page]` route: pages 2..N (page 1 is the index
 * route). Never returns [] — `output: "export"` requires at least one param,
 * so single-page and disabled listings emit a sentinel that the page body
 * 404s via its bounds check (`dynamicParams = false` keeps everything else out).
 */
export function paginationStaticParams(
  totalItems: number,
  pageSize: number,
  opts: { enabled?: boolean; disabledSentinel?: string } = {},
): { page: string }[] {
  const pages = pageNumbers(totalItems, pageSize);
  if (opts.enabled === false) return [{ page: opts.disabledSentinel ?? '2' }];
  if (pages.length === 0) return [{ page: '2' }];
  return pages.map(page => ({ page: page.toString() }));
}
