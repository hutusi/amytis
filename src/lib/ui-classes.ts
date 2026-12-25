/**
 * Shared Tailwind class strings for repeated component styling, composed via
 * `cn()` at call sites. Component-shaped patterns (labels, dots, headings)
 * live as primitives in `src/components/ui/`; these are the fragments that
 * attach to existing elements (card wrappers, cover images) where wrapping in
 * a component would be awkward. Mirrors the `PROSE_CLASSES` pattern in
 * `prose-classes.ts`.
 */

/**
 * Hover chrome for an interactive card whose hover is driven by a `.group`
 * ancestor (the `<Link className="group">` wrapper). Compose onto `.ink-card`.
 */
export const CARD_HOVER =
  'group-hover:border-accent/30 group-hover:bg-surface-soft group-hover:shadow-md group-hover:shadow-accent/5';

/**
 * Cover-image zoom-on-hover, with a `duration-500` transition. The homepage's
 * larger featured covers use COVER_ZOOM_SLOW. A separate constant, not
 * `cn(COVER_ZOOM, 'duration-700')`: cn() doesn't resolve conflicts, and two
 * durations would be decided by stylesheet order.
 */
export const COVER_ZOOM =
  'h-full w-full object-cover transition-transform duration-500 group-hover:scale-105';

export const COVER_ZOOM_SLOW =
  'h-full w-full object-cover transition-transform duration-700 group-hover:scale-105';

/**
 * The knowledge graph's stand-in while its code and data load. As tall as the
 * desktop graph (26px filter strip + 16px gap + 600px canvas) so the page
 * below doesn't jump when it arrives. Shared from here because the lazy
 * loader can't import from KnowledgeGraph without pulling in d3.
 */
export const GRAPH_PLACEHOLDER = 'flex min-h-[642px] items-center justify-center';

/**
 * A page's dot by its type, in the knowledge graph and in the small graph of a
 * note's connections. Kept here for the same reason: no d3.
 */
export const NODE_COLORS: Record<string, string> = {
  note: 'var(--accent)',
  post: '#2563eb',
  flow: '#f59e0b',
  series: '#10b981',
};

/**
 * One slide of a `:::slides` deck: a full-width snap point in the deck's
 * horizontal track (remark-slide-deck stamps it on each slide wrapper).
 * `snap-always` stops a fast swipe from skipping slides; in print the track
 * stacks the slides, one unbroken block each.
 */
export const SLIDE_DECK_SLIDE =
  'flex w-full shrink-0 snap-start snap-always items-center justify-center break-inside-avoid print:mb-4';

/**
 * The uppercase micro-label base styling. The `MetaLabel` primitive in
 * `src/components/ui/` is the preferred way to render these; this raw-string
 * helper exists for the few cases that need the classes on a non-label element
 * (e.g. a `<Link>` that is itself styled as a label). Keep this the single
 * source of truth for the string.
 */
export const META_LABEL_BASE = 'text-[10px] font-sans font-bold uppercase tracking-widest';

export function metaLabel(tone: 'muted' | 'accent' = 'muted'): string {
  return `${META_LABEL_BASE} ${tone === 'accent' ? 'text-accent' : 'text-muted'}`;
}

/**
 * Embedded pages (rehype-embeds, docs/EMBEDS.md). The frame clips an
 * iframe's corners; a local demo's frame also draws a border and gives way to
 * the print note on paper (an iframe prints as a blank box). A bare iframe's
 * frame carries its own margin; inside a figure, the figure spaces it.
 */
export const EMBED_FRAME = 'overflow-hidden rounded-lg';
export const EMBED_FRAME_BARE = 'my-6 overflow-hidden rounded-lg';
export const EMBED_FRAME_LOCAL = 'overflow-hidden rounded-lg border border-line print:hidden';
/** A local iframe with an authored `style` keeps its look; only print swaps it out. */
export const EMBED_FRAME_AUTHORED = 'print:hidden';
/** The caption row: the author's caption, then the "open in new tab" link. */
export const EMBED_CAPTION = 'flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1';
export const EMBED_OPEN = 'shrink-0 print:hidden';
export const EMBED_PRINT_NOTE = 'hidden print:block';
