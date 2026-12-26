import IntentLink from './IntentLink';
import MetaLabel from '@/components/ui/MetaLabel';
import type { ConnectedPage, PageConnections } from '@/lib/content/discovery';
import { contentTypeLabel, getTranslator } from '@/lib/i18n';
import { NODE_COLORS } from '@/lib/ui-classes';

interface ConnectionsProps {
  connections: PageConnections;
  locale: string;
  /** 'section' goes below the note and looks like the Backlinks section after it. */
  variant?: 'sidebar' | 'section';
}

/** More than this and the titles no longer fit; the full graph has the rest. */
export const MAX_CONNECTIONS = 8;

// The graph is drawn 264 wide, as in the note sidebar, and stretches sideways
// to the width it gets. Heights are pixels.
const WIDTH = 264;
const CENTER_X = WIDTH / 2;
const EDGE_TO_DOT = 27; // a label's line, then half a dot
const DOT_REACH = 12; // the part of a dot's link beyond the dot's middle
const DOT_TO_CENTER = 48;
const DOT_TO_DOT = 44; // room for a label between two rows

interface Point { x: number; y: number }
interface Spot extends Point {
  /** Above the note: its label is over the dot, and under it otherwise. */
  above: boolean;
  /** The part of the width its label may fill. */
  from: number;
  to: number;
}

/**
 * Where up to MAX_CONNECTIONS dots go: rows of two, above and below the note.
 * Each has half the width for its label, or all of it when alone in its row, so
 * labels never overlap, however many there are and however long.
 */
export function layoutConnections(count: number): { height: number; center: Point; spots: Spot[] } {
  const rows = Math.ceil(count / 2);
  const rowsAbove = Math.ceil(rows / 2);
  const reach = (n: number) => (n === 0 ? 10 : EDGE_TO_DOT + (n - 1) * DOT_TO_DOT + DOT_TO_CENTER);
  const center = { x: CENTER_X, y: reach(rowsAbove) };

  const spots = Array.from({ length: count }, (_, i): Spot => {
    const row = Math.floor(i / 2);
    const above = row < rowsAbove;
    // Rows fill from the top. Count them from the note outwards.
    const fromCenter = above ? rowsAbove - 1 - row : row - rowsAbove;
    const y = center.y + (above ? -1 : 1) * (DOT_TO_CENTER + fromCenter * DOT_TO_DOT);
    // The farther row stands closer to the middle, clear of the nearer one's lines.
    const inset = fromCenter === 0 ? 62 : 96;
    const left = i % 2 === 0;
    const alone = left && i === count - 1;
    return { x: left ? inset : WIDTH - inset, y, above, from: left ? 0 : CENTER_X, to: left && !alone ? CENTER_X : WIDTH };
  });
  return { height: center.y + reach(rows - rowsAbove), center, spots };
}

/** The line between two dots. One that would run through the note bends around it, or it would seem to join them. */
function linePath(a: Point, b: Point, center: Point): string {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length = Math.hypot(dx, dy);
  const distance = Math.abs(dx * (center.y - a.y) - dy * (center.x - a.x)) / length;
  if (distance > 24) return `M${a.x} ${a.y}L${b.x} ${b.y}`;
  const side = dy > 0 ? -1 : 1; // to the left: the note's label is on the right
  const bend = 64;
  return `M${a.x} ${a.y}Q${Math.round((a.x + b.x) / 2 + (side * dy * bend) / length)} ${Math.round((a.y + b.y) / 2 - (side * dx * bend) / length)} ${b.x} ${b.y}`;
}

const percent = (x: number) => `${(x / WIDTH) * 100}%`;

/**
 * The pages linked to or from a note, as a small graph. Static markup: the page
 * needs neither d3 nor a script for it. The caller leaves it out when there are
 * no connections.
 */
export default function Connections({ connections, locale, variant = 'sidebar' }: ConnectionsProps) {
  const { t, tWith } = getTranslator(locale);
  const pages = connections.pages.slice(0, MAX_CONNECTIONS);
  const more = connections.pages.length - pages.length;
  const { height, center, spots } = layoutConnections(pages.length);

  // A flow without a title of its own is called by its date.
  const label = ({ type, title }: ConnectedPage) =>
    type === 'flow' && /^\d{4}-\d{2}-\d{2}$/.test(title)
      ? tWith('connections_flow', { flow: contentTypeLabel(type, locale), date: title })
      : title;

  return (
    <nav aria-label={t('connections')} className={variant === 'section' ? 'mt-12 pt-12 border-t border-line print:hidden' : 'print:hidden'}>
      <div className={`flex items-center justify-between ${variant === 'section' ? 'mb-4' : 'mb-3'}`}>
        {variant === 'section'
          ? <h3 className="text-sm font-sans font-semibold uppercase tracking-widest text-muted">{t('connections')}</h3>
          : <MetaLabel>{t('connections')}</MetaLabel>}
        <IntentLink href="/graph" className="text-xs text-muted hover:text-accent no-underline transition-colors">
          {t('connections_full_graph')}
        </IntentLink>
      </div>
      <div className="relative max-w-sm text-xs leading-4" style={{ height }}>
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${WIDTH} ${height}`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
          fill="none"
          stroke="var(--muted)"
          strokeOpacity={0.45}
          strokeWidth={1.2}
        >
          {spots.map((spot, i) => (
            <path key={pages[i].url} d={`M${center.x} ${center.y}L${spot.x} ${spot.y}`} vectorEffect="non-scaling-stroke" />
          ))}
          {connections.links.filter(([, b]) => b < pages.length).map(([a, b]) => (
            <path key={`${a}-${b}`} d={linePath(spots[a], spots[b], center)} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        <span
          aria-hidden="true"
          className="absolute size-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
          style={{ left: percent(center.x), top: center.y }}
        />
        {/* Labels cover the lines behind them. */}
        <span
          className="absolute ml-4 -translate-y-1/2 bg-background font-bold text-heading"
          style={{ left: percent(center.x), top: center.y }}
        >
          {t('connections_this_note')}
        </span>
        <ul>
          {pages.map((page, i) => {
            const { x, y, above, from, to } = spots[i];
            const text = label(page);
            // The label sits over its dot, and moves over as it gets longer:
            // the space it leaves is shared out as the dot divides the width.
            const before = (x - from) / (to - from);
            return (
              <li key={page.url}>
                {/* The link is as large as its label's space and its dot, though only
                    those two take the mouse: keyboard focus scrolls a link into view,
                    and can't do that for one without a size. */}
                <IntentLink
                  href={page.url}
                  title={`${contentTypeLabel(page.type, locale)}: ${page.title}`}
                  className="group pointer-events-none absolute text-muted no-underline outline-none transition-colors hover:text-accent focus-visible:text-accent"
                  style={{
                    left: percent(from),
                    width: percent(to - from),
                    top: y - (above ? EDGE_TO_DOT : DOT_REACH),
                    height: EDGE_TO_DOT + DOT_REACH,
                  }}
                >
                  <span className={`absolute inset-x-0 flex px-1 ${above ? 'top-0' : 'bottom-0'}`}>
                    <span style={{ flex: `${before} 1 0` }} />
                    <span className="pointer-events-auto min-w-0 truncate rounded-sm bg-background outline-accent group-focus-visible:outline-2">{text}</span>
                    <span style={{ flex: `${1 - before} 1 0` }} />
                  </span>
                  <span
                    className="pointer-events-auto absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center"
                    style={{ left: `${before * 100}%`, top: above ? EDGE_TO_DOT : DOT_REACH }}
                  >
                    <span
                      className={`rounded-full transition-transform group-hover:scale-125 group-focus-visible:scale-125 ${page.type === 'note' ? 'size-3.5' : 'size-3'}`}
                      style={{ background: NODE_COLORS[page.type] }}
                    />
                  </span>
                </IntentLink>
              </li>
            );
          })}
        </ul>
      </div>
      {more > 0 && (
        <IntentLink href="/graph" className="mt-2 inline-block text-xs text-muted hover:text-accent no-underline transition-colors">
          {tWith('connections_more', { count: more })}
        </IntentLink>
      )}
    </nav>
  );
}
