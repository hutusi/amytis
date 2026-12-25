'use client';

import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ComponentType,
  type FocusEvent,
  type PointerEvent,
} from 'react';
import type { WikilinkCardProps } from '@/components/WikilinkCard';

/** What the card says about the linked page, written by remark-wikilinks. */
export interface WikilinkPreviewData {
  /** The page's type, in the reader's language. */
  label: string;
  title: string;
  excerpt?: string;
}

interface WikilinkPreviewProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  preview: WikilinkPreviewData;
}

function NoCard() {
  return null;
}

// The card loads on demand. MarkdownRenderer's client components share one
// chunk per route, so a static import would put it on every article page,
// wiki links or not. A failed download leaves a plain link.
const loadCard = () => import('@/components/WikilinkCard');
const WikilinkCard = lazy<ComponentType<WikilinkCardProps>>(() => loadCard().catch(() => ({ default: NoCard })));

// Long enough that crossing a link on the way elsewhere opens nothing, and
// that the pointer can cross the gap between a link and its card.
const HOVER_DELAY = 150;

/**
 * A resolved wiki link that shows a card about its page while a mouse is over
 * it or the keyboard focuses it. Touch is left out on purpose: a tap follows
 * the link. The card (WikilinkCard) stays while the pointer is on it.
 */
export default function WikilinkPreview({ preview, children, ...link }: WikilinkPreviewProps) {
  const id = useId();
  const [open, setOpen] = useState<{ link: HTMLAnchorElement; pointerY?: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // What keeps the card open. Either one is enough: a mouse that leaves a
  // focused link must not close its card.
  const held = useRef({ pointer: false, focus: false });

  useEffect(() => () => clearTimeout(timer.current), []);

  const close = () => {
    clearTimeout(timer.current);
    setOpen(null);
  };
  const release = (by: 'pointer' | 'focus') => {
    held.current[by] = false;
    clearTimeout(timer.current);
    if (held.current.pointer || held.current.focus) return;
    timer.current = setTimeout(() => setOpen(null), HOVER_DELAY);
  };

  const onPointerEnter = (event: PointerEvent<HTMLAnchorElement>) => {
    if (event.pointerType === 'touch') return;
    const { currentTarget, clientY } = event;
    held.current.pointer = true;
    clearTimeout(timer.current);
    loadCard().catch(() => {});
    timer.current = setTimeout(() => setOpen(current => current ?? { link: currentTarget, pointerY: clientY }), HOVER_DELAY);
  };
  const onFocus = (event: FocusEvent<HTMLAnchorElement>) => {
    // Not the focus a click or a tap leaves behind.
    if (!event.currentTarget.matches(':focus-visible')) return;
    held.current.focus = true;
    clearTimeout(timer.current);
    const { currentTarget } = event;
    setOpen(current => current ?? { link: currentTarget });
  };

  return (
    <>
      <a
        {...link}
        aria-describedby={open ? id : undefined}
        onPointerEnter={onPointerEnter}
        onPointerLeave={() => release('pointer')}
        onFocus={onFocus}
        onBlur={() => release('focus')}
        onClick={close}
      >
        {children}
      </a>
      {open && (
        <Suspense fallback={null}>
          <WikilinkCard
            id={id}
            link={open.link}
            pointerY={open.pointerY}
            {...preview}
            onClose={close}
            onPointerEnter={() => {
              held.current.pointer = true;
              clearTimeout(timer.current);
            }}
            onPointerLeave={() => release('pointer')}
          />
        </Suspense>
      )}
    </>
  );
}
