'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import type { BookTocItem, BookTocSection, BookChapterRef, BookChapterEntry } from '@/lib/content/books';
import { useLanguage } from './LanguageProvider';
import PrevNextNav from './PrevNextNav';
import MetaLabel from './ui/MetaLabel';
import { getBookChapterUrl, getBookUrl, localizeUrl } from '@/lib/urls';

interface BookMobileNavProps {
  bookSlug: string;
  bookTitle: string;
  toc: BookTocItem[];
  chapters: BookChapterEntry[];
  currentChapter: string;
}

export default function BookMobileNav({ bookSlug, bookTitle, toc, chapters, currentChapter }: BookMobileNavProps) {
  const { t, language } = useLanguage();
  const [isExpanded, setIsExpanded] = useState(false);
  const listId = useId();

  const currentIndex = chapters.findIndex(ch => ch.id === currentChapter);
  const prevChapter = currentIndex > 0 ? chapters[currentIndex - 1] : null;
  const nextChapter = currentIndex < chapters.length - 1 ? chapters[currentIndex + 1] : null;

  const renderChapterRow = (ch: BookChapterRef, key: string) => {
    const isCurrent = ch.id === currentChapter;
    const chIdx = chapters.findIndex(c => c.id === ch.id);
    const isPast = chIdx >= 0 && chIdx < currentIndex;
    return isCurrent ? (
      <div key={key} aria-current="page" className="flex items-center gap-3 py-1.5 px-2 rounded-lg bg-accent/5">
        <span className="text-sm font-semibold text-accent truncate">{ch.title}</span>
      </div>
    ) : (
      <Link
        key={key}
        href={localizeUrl(getBookChapterUrl(bookSlug, ch.id), language)}
        className={`block py-1.5 px-2 rounded-lg text-sm no-underline hover:bg-surface-soft transition-colors ${
          isPast ? 'text-foreground/70 hover:text-foreground' : 'text-muted hover:text-foreground'
        }`}
      >
        {ch.title}
      </Link>
    );
  };

  const renderSection = (section: BookTocSection, key: string) => (
    <div key={key}>
      <div className="text-[10px] font-sans font-bold uppercase tracking-wider text-muted px-2 py-1.5">
        {section.section}
      </div>
      <div className="space-y-1 pl-2">
        {section.items.map((child, idx) =>
          'section' in child
            ? renderSection(child, `${key}-${idx}`)
            : renderChapterRow(child, `${key}-${child.id}`)
        )}
      </div>
    </div>
  );

  return (
    <div className="ink-card lg:hidden p-5">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <Link href={localizeUrl(getBookUrl(bookSlug), language)} className="group flex items-center gap-2 no-underline">
          <MetaLabel tone="accent">
            {t('book')}
          </MetaLabel>
          <span className="text-[10px] text-muted">&bull;</span>
          <span className="text-sm font-serif font-bold text-heading group-hover:text-accent transition-colors">
            {bookTitle}
          </span>
        </Link>
        <span className="text-xs font-mono text-muted bg-surface-soft px-2 py-0.5 rounded-full">
          {currentIndex + 1}/{chapters.length}
        </span>
      </div>

      {/* Progress bar */}
      <div className="h-1 bg-surface-soft rounded-full overflow-hidden mb-4">
        <div
          className="h-full bg-accent/60 rounded-full transition-all duration-500"
          style={{ width: `${((currentIndex + 1) / chapters.length) * 100}%` }}
        />
      </div>

      {/* Prev / Next */}
      <div className="mb-3">
        <PrevNextNav
          prev={prevChapter ? { href: localizeUrl(getBookChapterUrl(bookSlug, prevChapter.id), language), title: prevChapter.title } : null}
          next={nextChapter ? { href: localizeUrl(getBookChapterUrl(bookSlug, nextChapter.id), language), title: nextChapter.title } : null}
        />
      </div>

      {/* Toggle to expand full chapter list */}
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        aria-expanded={isExpanded}
        aria-controls={listId}
        className="w-full flex items-center justify-center gap-2 py-2 text-xs font-sans text-muted hover:text-accent transition-colors"
      >
        <span className="divider-hairline" />
        <span className="flex items-center gap-1">
          {isExpanded ? t('hide') : t('chapters_count')}
          <svg
            className={`w-3 h-3 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
            fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </span>
        <span className="divider-hairline" />
      </button>

      {/* Collapsible chapter list */}
      {isExpanded && (
        <div id={listId} className="mt-3 space-y-2 animate-slide-down">
          {toc.map((item, tocIdx) => {
            if ('part' in item) {
              return (
                <div key={`part-${tocIdx}`}>
                  <div className="text-[10px] font-sans font-bold uppercase tracking-wider text-muted px-2 py-1.5">
                    {item.part}
                  </div>
                  <div className="space-y-1">
                    {item.chapters.map(ch => renderChapterRow(ch, `part-${tocIdx}-${ch.id}`))}
                  </div>
                </div>
              );
            }
            if ('section' in item) {
              return renderSection(item, `section-${tocIdx}`);
            }
            return renderChapterRow(item, `chapter-${item.id}`);
          })}
        </div>
      )}
    </div>
  );
}
