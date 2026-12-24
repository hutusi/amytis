'use client';

import { useState, useCallback } from 'react';
import Link from 'next/link';
import IntentLink from './IntentLink';
import HorizontalScroll from './HorizontalScroll';
import CoverImage from './CoverImage';
import SectionHeading from './ui/SectionHeading';
import { useLanguage } from './LanguageProvider';
import { shuffle, shuffleSeeded, seedFromKeys } from '@/lib/shuffle';
import { byDateAsc, byDateDesc } from '@/lib/sort';
import { getSeriesListUrl, localizeUrl } from '@/lib/urls';
import { COVER_ZOOM_SLOW } from '@/lib/ui-classes';

export interface SeriesItem {
  name: string;
  title: string;
  excerpt: string;
  coverImage?: string;
  url: string;
  postCount: number;
  /** Each link is built by the caller: a collection's posts keep their own URLs. */
  topPosts: { slug: string; title: string; url: string }[];
  date: string;
}

type SeriesOrder = 'shuffle' | 'date-desc' | 'date-asc';

interface CuratedSeriesSectionProps {
  allSeries: SeriesItem[];
  maxItems: number;
  order?: SeriesOrder;
  /** The home's locale: links point into its content tree. */
  locale: string;
}

// For 'shuffle', a seeded permutation keyed off the content so server and client
// render the same order — no post-hydration swap. The user can still re-roll to
// a fresh random order via the shuffle control.
function initialOrder(series: SeriesItem[], order: SeriesOrder): SeriesItem[] {
  if (order === 'date-desc') return [...series].sort(byDateDesc);
  if (order === 'date-asc')  return [...series].sort(byDateAsc);
  return shuffleSeeded(series, seedFromKeys(series.map(s => s.name)));
}

export default function CuratedSeriesSection({ allSeries, maxItems, order = 'shuffle', locale }: CuratedSeriesSectionProps) {
  const { t } = useLanguage();
  // Seeded shuffle is stable across the SSR/hydration boundary, so the initial
  // order is computed once and never swapped after mount.
  const [displayed, setDisplayed] = useState(() => initialOrder(allSeries, order).slice(0, maxItems));

  const handleShuffle = useCallback(() => {
    setDisplayed(shuffle(allSeries).slice(0, maxItems));
  }, [allSeries, maxItems]);

  if (allSeries.length === 0) return null;

  return (
    <section id="featured-series" className="mb-12 sm:mb-24">
      <div className="flex items-center justify-between mb-8">
        <SectionHeading>{t('curated_series')}</SectionHeading>
        <div className="flex items-center gap-4">
          {order === 'shuffle' && allSeries.length > maxItems && (
            <button
              onClick={handleShuffle}
              className="rounded-sm text-sm text-muted transition-colors hover:text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2"
              aria-label={t('shuffle_series')}
              title={t('shuffle_series')}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
              </svg>
            </button>
          )}
          <Link href={localizeUrl(getSeriesListUrl(), locale)} className="text-sm text-muted hover:text-accent transition-colors no-underline">
            {t('all_series')} →
          </Link>
        </div>
      </div>
      <HorizontalScroll>
        <div className={`flex gap-8 ${displayed.length > 1 ? 'pb-4' : ''}`}>
          {displayed.map((series) => (
            <div
              key={series.name}
              className={`card-base group flex flex-col p-0 overflow-hidden snap-start ${
                displayed.length > 1
                  ? 'w-[85vw] md:w-[calc(50%-1rem)] flex-shrink-0'
                  : 'flex-1 md:max-w-[calc(50%-1rem)]'
              }`}
            >
              {/* Duplicate of the title link below: kept out of the Tab order and the a11y tree. */}
              <IntentLink href={series.url} tabIndex={-1} aria-hidden="true" className="relative h-44 w-full overflow-hidden bg-surface-soft block">
                <CoverImage
                  src={series.coverImage}
                  title={series.title}
                  slug={series.name}
                  className={COVER_ZOOM_SLOW}
                  sizes="(min-width: 1200px) 536px, (min-width: 768px) 50vw, 85vw"
                />
                <div className="absolute inset-0 bg-black/10 group-hover:bg-transparent transition-colors duration-500" />
              </IntentLink>
              <div className="p-6 flex flex-col flex-1 relative z-10">
                <div className="mb-4">
                  <span className="badge-accent">
                    {series.postCount} {t('parts')}
                  </span>
                </div>
                <h3 className="mb-3 font-serif text-2xl font-bold text-heading group-hover:text-accent transition-colors line-clamp-2">
                  <IntentLink href={series.url} className="no-underline focus-visible:text-accent">
                    {series.title}
                  </IntentLink>
                </h3>
                <p className="mb-6 text-muted font-serif italic line-clamp-2 text-base">
                  {series.excerpt}
                </p>
                <div className="mt-auto pt-6 border-t border-line">
                  <div className="flex flex-col gap-2">
                    {series.topPosts.map((p, idx) => (
                      <IntentLink
                        key={p.url}
                        href={p.url}
                        className="flex items-center gap-3 group/link no-underline"
                      >
                        <span className="flex-shrink-0 w-6 h-6 rounded-full bg-surface-soft text-[10px] flex items-center justify-center font-mono text-muted group-hover/link:bg-accent/10 group-hover/link:text-accent transition-colors">
                          {idx + 1}
                        </span>
                        <span className="text-sm text-foreground/80 group-hover/link:text-accent transition-colors truncate">
                          {p.title}
                        </span>
                      </IntentLink>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </HorizontalScroll>
    </section>
  );
}
