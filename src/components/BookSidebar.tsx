'use client';

import { useState, useRef } from 'react';
import Link from 'next/link';
import IntentLink from './IntentLink';
import type { BookTocItem, BookTocSection, BookChapterRef, BookChapterEntry } from '@/lib/content/books';
import type { Heading } from '@/lib/content/types';
import { useLanguage } from './LanguageProvider';
import { useSidebarAutoScroll } from '@/hooks/useSidebarAutoScroll';
import { indexBookToc, tocItemKey } from '@/lib/book-toc';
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

  const { order, groupKeys, placesOf } = indexBookToc(toc);
  const currentPlaces = placesOf.get(currentChapter) ?? [];
  const currentGroups = currentPlaces.flatMap(place => place.groups);
  // A chapter listed twice is shown in both places. Its number is that of the
  // first, so the sidebar scrolls there too.
  const mainPlace = currentPlaces.at(0);

  // Collapsed parts and sections, by group key. All but those around the current chapter.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(groupKeys.map(key => [key, !currentGroups.includes(key)])),
  );
  // The state outlives an edit to the table of contents in `bun dev`, so a
  // section that always stays open now may still be stored as closed.
  const isCollapsed = (key: string) => groupKeys.includes(key) && collapsed[key];
  const toggleGroup = (key: string) => {
    setCollapsed(prev => ({ ...prev, [key]: !prev[key] }));
  };

  // Re-run auto-scroll when the chapter changes AND when its part/section becomes visible.
  // Without the visibility check, navigating into a collapsed group would trigger
  // the expansion effect but the chapter DOM element wouldn't exist yet, so scroll
  // would silently do nothing.
  const isCurrentChapterVisible = mainPlace !== undefined && !mainPlace.groups.some(isCollapsed);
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
  const renderChapterItem = (ch: BookChapterRef, key: string) => {
    const isCurrent = ch.id === currentChapter;
    const isPast = (order.get(ch.id) ?? 0) < currentIndex;

    return (
      <li key={key} ref={key === mainPlace?.key ? currentItemRef : undefined}>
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

  // Title of a part or section: a button, unless the group always stays open.
  const renderGroupTitle = (title: string, key: string, depth: number, collapsible: boolean) => {
    const indent = Math.min(depth, MAX_INDENT_DEPTH) * INDENT_STEP_PX;
    const style = depth > 0 ? { paddingLeft: `${indent + 8}px` } : undefined;
    const text = `font-sans font-bold uppercase tracking-wider text-muted ${depth === 0 ? 'text-[11px]' : 'text-[10px]'}`;
    if (!collapsible) return <div className={`py-2 px-2 -mx-2 ${text}`} style={style}>{title}</div>;

    return (
      <button
        onClick={() => toggleGroup(key)}
        className="w-full flex items-center justify-between gap-2 py-2 px-2 -mx-2 rounded-lg text-left hover:bg-surface-soft transition-colors group"
        style={style}
        aria-expanded={!isCollapsed(key)}
      >
        <span className={`${text} group-hover:text-foreground transition-colors`}>{title}</span>
        <ChevronIcon direction="down" className={`w-3.5 h-3.5 text-muted flex-shrink-0 transition-transform duration-200 ${isCollapsed(key) ? '' : 'rotate-180'}`} />
      </button>
    );
  };

  // Recursive section renderer.
  const renderSectionItem = (section: BookTocSection, key: string, depth: number): React.ReactNode => {
    const indent = Math.min(depth, MAX_INDENT_DEPTH) * INDENT_STEP_PX;

    return (
      <li key={key}>
        {renderGroupTitle(section.section, key, depth, section.collapsible !== false)}
        {!isCollapsed(key) && (
          <ul
            className="space-y-0.5 mt-1 mb-3 animate-slide-down"
            style={depth > 0 ? { paddingLeft: `${indent}px` } : undefined}
          >
            {section.items.map((child, idx) =>
              'section' in child
                ? renderSectionItem(child, tocItemKey(idx, key), depth + 1)
                : renderChapterItem(child, tocItemKey(idx, key))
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
            const key = tocItemKey(tocIdx);
            if ('section' in item) {
              return renderSectionItem(item, key, 0);
            }
            if ('part' in item) {
              return (
                <li key={key}>
                  {renderGroupTitle(item.part, key, 0, true)}
                  {!isCollapsed(key) && (
                    <ul className="space-y-0.5 mt-1 mb-3 animate-slide-down">
                      {item.chapters.map((ch, idx) => renderChapterItem(ch, tocItemKey(idx, key)))}
                    </ul>
                  )}
                </li>
              );
            }
            return renderChapterItem(item, key);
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
