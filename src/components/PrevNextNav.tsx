'use client';

import Link from 'next/link';
import { useLanguage } from './LanguageProvider';
import MetaLabel from './ui/MetaLabel';
import { ChevronIcon } from '@/components/ui/icons';

interface NavItem {
  href: string;
  title: string;
}

interface PrevNextNavProps {
  prev: NavItem | null;
  next: NavItem | null;
  size?: 'sm' | 'lg';
}

export default function PrevNextNav({ prev, next, size = 'sm' }: PrevNextNavProps) {
  const { t } = useLanguage();
  const isLg = size === 'lg';
  const padding = isLg ? 'py-4 px-5' : 'py-2.5 px-3';
  const rounding = isLg ? 'rounded-xl' : 'rounded-lg';
  const iconSize = isLg ? 'w-5 h-5' : 'w-4 h-4';
  const gap = isLg ? 'gap-3' : 'gap-2';
  const titleClass = isLg ? 'text-sm font-medium text-foreground/80 group-hover:text-foreground truncate transition-colors' : 'text-sm text-foreground/80 group-hover:text-foreground truncate transition-colors';
  const labelMargin = isLg ? 'mb-1' : 'mb-0.5';

  // min-w-0 on the flex-1 links lets long titles truncate: a flex item's
  // default min-width (its content width) otherwise pushed the Next link
  // past the card edge on phones.
  return (
    <div className={`flex print:hidden ${isLg ? 'gap-4' : 'gap-3'}`}>
      {prev ? (
        <Link
          href={prev.href}
          className={`flex-1 min-w-0 flex items-center ${gap} ${padding} ${rounding} bg-surface-faint hover:bg-surface-soft no-underline transition-colors group`}
        >
          <ChevronIcon direction="left" className={`${iconSize} flex-shrink-0 text-muted group-hover:text-accent transition-colors`} />
          <div className="min-w-0">
            <MetaLabel className={`block ${labelMargin}`}>{t('prev')}</MetaLabel>
            <span className={`block ${titleClass}`}>{prev.title}</span>
          </div>
        </Link>
      ) : (
        <div className="flex-1" />
      )}
      {next ? (
        <Link
          href={next.href}
          className={`flex-1 min-w-0 flex items-center justify-end ${gap} ${padding} ${rounding} bg-surface-faint hover:bg-surface-soft no-underline transition-colors group text-right`}
        >
          <div className="min-w-0">
            <MetaLabel className={`block ${labelMargin}`}>{t('next')}</MetaLabel>
            <span className={`block ${titleClass}`}>{next.title}</span>
          </div>
          <ChevronIcon direction="right" className={`${iconSize} flex-shrink-0 text-muted group-hover:text-accent transition-colors`} />
        </Link>
      ) : (
        <div className="flex-1" />
      )}
    </div>
  );
}
