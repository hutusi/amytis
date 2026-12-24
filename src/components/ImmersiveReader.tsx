'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import ImmersiveReaderTopBar from '@/components/ImmersiveReaderTopBar';
import {
  InsideReaderContext,
  useImmersiveReading,
  type ReadingColumnWidth,
  type ReadingFontSize,
} from '@/components/ImmersiveReadingProvider';

const FONT_SIZE_REM: Record<ReadingFontSize, string> = {
  s: '1rem',
  m: '1.125rem',
  l: '1.25rem',
  xl: '1.5rem',
};

const COLUMN_WIDTH_CLASS: Record<ReadingColumnWidth, string> = {
  narrow: 'max-w-2xl', //  672px — comfortable focused column
  medium: 'max-w-4xl', //  896px
  wide: 'max-w-[88rem]', // 1408px — default; fills a widescreen without going edge-to-edge
  full: 'max-w-none', //  unconstrained
};

const COLUMN_PADDING_CLASS: Record<ReadingColumnWidth, string> = {
  narrow: 'px-6 sm:px-8',
  medium: 'px-6 sm:px-8',
  wide: 'px-6 sm:px-10',
  full: 'px-6 sm:px-10',
};

interface ImmersiveReaderProps {
  /** Breadcrumb root link — book detail page for books, series index for series. */
  rootHref: string;
  /** Left side of the top-bar breadcrumb (book title or series title). */
  rootTitle: string;
  /** Right side of the breadcrumb (chapter or post title). */
  currentTitle: string;
  /** Pre-rendered sidebar element. Caller passes `<BookSidebar mode="fill" ...>`
   *  or `<ImmersiveSeriesSidebar ...>` so the overlay stays content-type-agnostic. */
  sidebar: ReactNode;
  children: ReactNode;
}

export default function ImmersiveReader({
  rootHref,
  rootTitle,
  currentTitle,
  sidebar,
  children,
}: ImmersiveReaderProps) {
  const { fontSize, readingTheme, columnWidth, sidebarOpen, registerReader } = useImmersiveReading();
  useEffect(() => registerReader(), [registerReader]);

  const mainRef = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    let rafId = 0;
    const compute = () => {
      const scrollable = main.scrollHeight - main.clientHeight;
      const pct =
        scrollable > 0
          ? Math.min(100, Math.max(0, (main.scrollTop / scrollable) * 100))
          : 0;
      setProgress(pct);
    };
    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(compute);
    };
    compute();
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      main.removeEventListener('scroll', onScroll);
    };
  }, []);

  const overlayStyle: CSSProperties = {
    ['--reading-font-size' as keyof CSSProperties]: FONT_SIZE_REM[fontSize],
  } as CSSProperties;

  return (
    <div
      data-reader-overlay
      data-reading-theme={readingTheme}
      style={overlayStyle}
      // `dark` is added when readingTheme === 'dark' so Tailwind's `dark:`
      // variants (notably `dark:prose-invert` in MarkdownRenderer) activate
      // inside the overlay even when the site itself is in light mode.
      // print:static/block lets the overlay flow onto pages; fixed with an
      // internal scroller, only one screen would print.
      className={`fixed inset-0 z-40 flex flex-col bg-background text-foreground print:static print:block ${
        readingTheme === 'dark' ? 'dark' : ''
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={rootTitle}
    >
      <ImmersiveReaderTopBar
        rootHref={rootHref}
        rootTitle={rootTitle}
        currentTitle={currentTitle}
      />

      {progress > 0 && (
        <div className="h-0.5 w-full bg-surface-soft shrink-0 print:hidden">
          <div
            className="h-full bg-accent/70 transition-[width] duration-150 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      <div className="flex-1 min-h-0 flex print:block">
        {sidebarOpen && (
          <aside className="w-[280px] shrink-0 border-r border-line bg-background/60 print:hidden">
            {sidebar}
          </aside>
        )}

        <main ref={mainRef} className="flex-1 min-w-0 overflow-y-auto print:overflow-visible">
          <article className={`${COLUMN_WIDTH_CLASS[columnWidth]} mx-auto ${COLUMN_PADDING_CLASS[columnWidth]} py-10`}>
            <InsideReaderContext.Provider value>{children}</InsideReaderContext.Provider>
          </article>
        </main>
      </div>
    </div>
  );
}
