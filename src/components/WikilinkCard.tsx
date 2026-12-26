'use client';

import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import MetaLabel from '@/components/ui/MetaLabel';
import type { WikilinkPreviewData } from '@/components/WikilinkPreview';

export interface WikilinkCardProps extends WikilinkPreviewData {
  id: string;
  /** The link the card is about. */
  link: HTMLAnchorElement;
  /** Where the mouse entered the link; absent when the keyboard opened the card. */
  pointerY?: number;
  onClose: () => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
}

const GAP = 10; // between the link and the card
const EDGE = 12; // between the card and the window's edge

/**
 * Below the link and aligned with it; above when it doesn't fit there and has
 * more room, and never past the window's edge. `room` is the height it can have.
 */
export function placeCard(
  line: { left: number; top: number; bottom: number },
  card: { width: number; height: number },
  view: { width: number; height: number },
): { left: number; top: number; room: number } {
  const left = Math.max(EDGE, Math.min(line.left, view.width - card.width - EDGE));
  const below = view.height - EDGE - (line.bottom + GAP);
  const above = line.top - GAP - EDGE;
  return card.height <= below || below >= above
    ? { left, top: line.bottom + GAP, room: below }
    : { left, top: line.top - GAP - card.height, room: above };
}

/**
 * Take as many lines off the end of `text` as the card is too high for `room`,
 * but leave `least`. It doesn't scroll instead: the keyboard couldn't scroll it.
 */
function shorten(text: HTMLElement, card: HTMLElement, room: number, least: number) {
  const excess = card.offsetHeight - room;
  if (excess <= 0) return;
  const lineHeight = parseFloat(getComputedStyle(text).lineHeight);
  const lines = Math.max(least, Math.round(text.offsetHeight / lineHeight) - Math.ceil(excess / lineHeight));
  Object.assign(text.style, lines > 0
    ? { display: '-webkit-box', webkitBoxOrient: 'vertical', webkitLineClamp: String(lines), overflow: 'hidden' }
    : { display: 'none' });
}

// Only one card at a time: a mouse can rest on one link while the keyboard
// focuses another.
let closeOpenCard: (() => void) | undefined;

/** The card of a wiki link (see WikilinkPreview, which loads this on demand). */
export default function WikilinkCard({
  id, link, pointerY, label, title, excerpt, onClose, onPointerEnter, onPointerLeave,
}: WikilinkCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLParagraphElement>(null);
  const excerptRef = useRef<HTMLParagraphElement>(null);
  const close = useEffectEvent(onClose);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    // A link can wrap: take the line the mouse is on, or the first one.
    const entered = pointerY === undefined ? 0 : [...link.getClientRects()].findIndex(line => pointerY <= line.bottom);
    const place = () => {
      const lines = link.getClientRects();
      const line = lines[entered] ?? lines[0] ?? link.getBoundingClientRect();
      const view = { width: document.documentElement.clientWidth, height: window.innerHeight };
      const fit = () => placeCard(line, { width: card.offsetWidth, height: card.offsetHeight }, view);
      // Whole again first: there may be more room now.
      titleRef.current?.removeAttribute('style');
      excerptRef.current?.removeAttribute('style');
      const { room } = fit();
      if (excerptRef.current) shorten(excerptRef.current, card, room, 0);
      if (titleRef.current) shorten(titleRef.current, card, room, 1);
      const { left, top } = fit();
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
      // The keyboard's link can be scrolled away from.
      card.style.visibility = line.bottom < 0 || line.top > view.height ? 'hidden' : '';
    };
    place();
    // Capture: the immersive reader scrolls inside its overlay.
    window.addEventListener('scroll', place, { capture: true, passive: true });
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, { capture: true });
      window.removeEventListener('resize', place);
    };
  }, [link, pointerY]);

  useEffect(() => {
    const dismiss = () => close();
    closeOpenCard?.();
    closeOpenCard = dismiss;
    // Capture, and no further: Escape closes the card, not the immersive
    // reader around it as well.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    // Something else took over, such as the search dialog.
    const onFocusIn = (event: globalThis.FocusEvent) => {
      if (event.target !== link) close();
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocusIn);
    window.addEventListener('pagehide', dismiss); // or Back brings the page with an open card
    return () => {
      if (closeOpenCard === dismiss) closeOpenCard = undefined;
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('pagehide', dismiss);
    };
  }, [link]);

  // Outside the article, which clips what sticks out of it. The immersive
  // reader has its own theme, so there the card goes into its overlay.
  return createPortal(
    <div
      ref={cardRef}
      id={id}
      role="tooltip"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className="fixed left-0 top-0 z-50 w-[340px] max-w-[80vw] rounded-xl border border-ink/[0.12] bg-background px-5 py-[18px] text-left shadow-[0_12px_32px_rgb(28_25_23/0.13)] dark:bg-[color-mix(in_srgb,var(--ink)_7%,var(--background))] dark:shadow-[0_14px_36px_rgb(0_0_0/0.4)] print:hidden"
    >
      <MetaLabel className="inline-block rounded border border-line px-1.5 py-0.5">{label}</MetaLabel>
      <p ref={titleRef} className="mt-2 break-words font-serif text-[17px] font-bold leading-[1.4] text-heading">{title}</p>
      {excerpt && <p ref={excerptRef} className="mt-1.5 line-clamp-4 break-words font-sans text-sm leading-[1.6] text-muted">{excerpt}</p>}
    </div>,
    link.closest('[data-reader-overlay]') ?? document.body,
  );
}
