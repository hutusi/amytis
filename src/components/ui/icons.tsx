import type { SVGProps } from 'react';

/**
 * Icons drawn in more than one place. One that is used once stays inline
 * where it is used. Size and color come from the caller's classes.
 */

const CHEVRONS = {
  left: 'M15 19l-7-7 7-7',
  right: 'M9 5l7 7-7 7',
  down: 'M19 9l-7 7-7-7',
} as const;

export function ChevronIcon({ direction, className, ...rest }: { direction: keyof typeof CHEVRONS } & SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} {...rest}>
      <path strokeLinecap="round" strokeLinejoin="round" d={CHEVRONS[direction]} />
    </svg>
  );
}

/** Two crossing arrows: show another random selection. */
export function ShuffleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
    </svg>
  );
}

/** Arrow out of a corner: the link leaves the site. */
export function ExternalLinkIcon({ className }: { className?: string }) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M7 17l9.2-9.2M17 17V7H7" />
    </svg>
  );
}

/** Four corners of a frame: immersive reading. Children draw inside the frame. */
export function FullscreenIcon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M3 7V5a2 2 0 0 1 2-2h2" />
      <path d="M17 3h2a2 2 0 0 1 2 2v2" />
      <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
      <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
      {children}
    </svg>
  );
}
