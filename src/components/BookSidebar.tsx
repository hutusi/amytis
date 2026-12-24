'use client';

import { useState, useRef } from 'react';
import Link from 'next/link';
import IntentLink from './IntentLink';
import type { BookTocItem, BookTocSection, BookChapterRef, BookChapterEntry } from '@/lib/content/books';
import type { Heading } from '@/lib/content/types';
import { useLanguage } from './LanguageProvider';
import { useSidebarAutoScroll } from '@/hooks/useSidebarAutoScroll';
import { indexBookToc, tocGroupKey } from '@/lib/book-toc';
import InlineBookToc from './InlineBookToc';
import MetaLabel from './ui/MetaLabel';
import { getBookChapterUrl, getBookUrl, getBooksListUrl, localizeUrl } from '@/lib/urls';
import { ChevronIcon } from '@/components/ui/icons';

interface BookSidebarProps {
  bookSlug: string;
  bookTitle: string;
  toc: BookTocItem[];
  chapters: BookChapterEntry[];
  currentChapter: string;
  headings?: Heading[];
  /**
   * 'page' (default): the historical layout — sticky inside the chapter grid,
   * hidden below lg.
   * 'fill': for use inside a fullscreen flex container (e.g. the immersive
   * reader overlay). No sticky, visible at all breakpoints; the parent owns
   * positioning + scroll.
   */
  mode?: 'page' | 'fill';
}

// Visual indent step in pixels per nesting depth. Caps at MAX_INDENT.
const INDENT_STEP_PX = 8;
const MAX_INDENT_DEPTH = 3;

export default function BookSidebar({ bookSlug, bookTitle, toc, chapters, currentChapter, headings = [], mode = 'page' }: BookSidebarProps) {
  const { t, language } = useLanguage();
  const currentIndex = chapters.findIndex(ch => ch.id === currentChapter);
  const currentItemRef = useRef<HTMLLIElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);

  const { order, groupKeys, groupsOf } = indexBookToc(toc);
  const currentPlaces = groupsOf.get(currentChapter) ?? []; // more than one if the book lists it twice
  const currentGroups = currentPlaces.flat();

  // Collapsed parts and sections, by group key. All but those around the current chapter.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(groupKeys.map(key => [key, !currentGroups.includes(key)])),
  );
  const toggleGroup = (key: string) => {
    setCollapsed(prev => ({ ...prev, [key]: !prev[key] }));
  };

  // Re-run auto-scroll when the chapter changes AND when its part/section becomes visible.
  // Without the visibility check, navigating into a collapsed group would trigger
  // the expansion effect but the chapter DOM element wouldn't exist yet, so scroll
  // would silently do nothing.
  const isCurrentChapterVisible = currentPlaces.some(groups => groups.every(key => !collapsed[key]));
  useSidebarAutoScroll(sidebarRef, currentItemRef, `${currentChapter}:${isCurrentChapterVisible}`);

  // Expand part / section ancestors containing current chapter when it changes.
  // Uses the "store info from previous renders" pattern so the state update
  // happens during render and React doesn't cascade.
  const [trackedChapter, setTrackedChapter] = useState(currentChapter);
  if (trackedChapter !== currentChapter) {
    setTrackedChapter(currentChapter);
    if (currentGroups.length > 0) {
      setCollapsed(prev => ({ ...prev, ...Object.fromEntries(currentGroups.map(key => [key, false])) }));
    }
  }

  // Render a chapter link + inline headings if current.
  const renderChapterItem = (ch: BookChapterRef, key?: string) => {
    const isCurrent = ch.id === currentChapter;
    const isPast = (order.get(ch.id) ?? 0) < currentIndex;

    return (
      <li key={key ?? ch.id} ref={isCurrent ? currentItemRef : undefined}>
        <IntentLink
          href={localizeUrl(getBookChapterUrl(bookSlug, ch.id), language)}
          className={`block py-2 px-3 rounded-lg text-sm no-underline transition-all duration-200 ${
            isCurrent
              ? 'bg-accent/10 text-accent font-semibold border-l-2 border-accent'
              : isPast
                ? 'text-foreground/70 hover:text-foreground hover:bg-surface-soft'
                : 'text-muted hover:text-foreground hover:bg-surface-soft'
          }`}
          aria-current={isCurrent ? 'page' : undefined}
        >
          {ch.title}
        </IntentLink>
        {isCurrent && <InlineBookToc headings={headings} />}
      </li>
    );
  };

  // Recursive section renderer with collapsible header.
  const renderSectionItem = (section: BookTocSection, parentKey: string | undefined, depth: number): React.ReactNode => {
    const key = tocGroupKey(section, parentKey);
    // Top-level sections default expanded if they contain current; nested
    // sections honor the same state. Honor `section.collapsible === false`
    // hint from the schema by forcing expanded state.
    const isCollapsed = section.collapsible === false ? false : collapsed[key];
    const indent = Math.min(depth, MAX_INDENT_DEPTH) * INDENT_STEP_PX;

    return (
      <li key={key}>
        <button
          onClick={() => toggleGroup(key)}
          className="w-full flex items-center justify-between gap-2 py-2 px-2 -mx-2 rounded-lg text-left hover:bg-surface-soft transition-colors group"
          style={depth > 0 ? { paddingLeft: `${indent + 8}px` } : undefined}
          aria-expanded={!isCollapsed}
        >
          <span className={`font-sans font-bold uppercase tracking-wider text-muted group-hover:text-foreground transition-colors ${depth === 0 ? 'text-[11px]' : 'text-[10px]'}`}>
            {section.section}
          </span>
          <ChevronIcon direction="down" className={`w-3.5 h-3.5 text-muted flex-shrink-0 transition-transform duration-200 ${isCollapsed ? '' : 'rotate-180'}`} />
        </button>

        {!isCollapsed && (
          <ul
            className="space-y-0.5 mt-1 mb-3 animate-slide-down"
            style={depth > 0 ? { paddingLeft: `${indent}px` } : undefined}
          >
            {section.items.map((child, idx) =>
              'section' in child
                ? renderSectionItem(child, key, depth + 1)
                : renderChapterItem(child, `${key}-${child.id}-${idx}`)
            )}
          </ul>
        )}
      </li>
    );
  };

  return (
    <aside
      ref={sidebarRef}
      className={
        mode === 'fill'
          ? 'block print:hidden w-full h-full overflow-y-auto px-4 py-6 scrollbar-hide hover:scrollbar-thin'
          : 'hidden lg:block print:hidden sticky top-20 self-start w-[280px] max-h-[calc(100vh-6rem)] overflow-y-auto pr-4 scrollbar-hide hover:scrollbar-thin'
      }
    >
      {/* Book Header */}
      <div className="mb-6 pb-4 border-b border-line">
        <div className="flex items-center justify-between mb-2">
          <MetaLabel tone="accent">
            {t('book')}
          </MetaLabel>
          <span className="text-xs font-mono text-muted whitespace-nowrap">
            {currentIndex + 1}/{chapters.length}
          </span>
        </div>
        <Link href={localizeUrl(getBookUrl(bookSlug), language)} className="group block no-underline">
          <h3 className="font-serif font-bold text-heading text-lg leading-snug group-hover:text-accent transition-colors">
            {bookTitle}
          </h3>
        </Link>
      </div>

      {/* TOC */}
      <nav aria-label={t('book_navigation')}>
        <ul className="space-y-1">
          {toc.map((item, tocIdx) => {
            if ('section' in item) {
              return renderSectionItem(item, undefined, 0);
            }
            if ('part' in item) {
              const key = tocGroupKey(item);
              const isCollapsed = collapsed[key];
              return (
                <li key={`part-${tocIdx}`}>
                  <button
                    onClick={() => toggleGroup(key)}
                    className="w-full flex items-center justify-between gap-2 py-2 px-2 -mx-2 rounded-lg text-left hover:bg-surface-soft transition-colors group"
                    aria-expanded={!isCollapsed}
                  >
                    <span className="text-[11px] font-sans font-bold uppercase tracking-wider text-muted group-hover:text-foreground transition-colors">
                      {item.part}
                    </span>
                    <ChevronIcon direction="down" className={`w-3.5 h-3.5 text-muted flex-shrink-0 transition-transform duration-200 ${isCollapsed ? '' : 'rotate-180'}`} />
                  </button>

                  {!isCollapsed && (
                    <ul className="space-y-0.5 mt-1 mb-3 animate-slide-down">
                      {item.chapters.map((ch) => renderChapterItem(ch))}
                    </ul>
                  )}
                </li>
              );
            }
            return renderChapterItem(item);
          })}
        </ul>
      </nav>

      {/* Footer */}
      <div className="mt-6 pt-4 border-t border-line">
        <Link
          href={localizeUrl(getBooksListUrl(), language)}
          className="text-xs font-sans text-muted hover:text-accent transition-colors no-underline flex items-center gap-1"
        >
          {t('all_books')}
          <ChevronIcon direction="right" className="w-3 h-3" />
        </Link>
      </div>
    </aside>
  );
}
