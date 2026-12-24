'use client';

import { useImmersiveReading } from '@/components/ImmersiveReadingProvider';
import { useLanguage } from '@/components/LanguageProvider';
import { FullscreenIcon } from '@/components/ui/icons';

export default function ImmersiveToggleButton() {
  const { enabled, toggle } = useImmersiveReading();
  const { t } = useLanguage();
  // The button is the "enter" affordance; in immersive mode the top bar's
  // exit (✕) is the only way out, so the inline button hides to avoid
  // duplicating the exit and reading "Exit reading mode" next to it. Owning
  // the visibility here means callers (PostLayout's article header, etc.)
  // don't need to gate it with `{!enabled && ...}` separately.
  if (enabled) return null;
  const label = t('immersive_reading');

  return (
    <button
      type="button"
      onClick={toggle}
      title={label}
      aria-label={label}
      className="inline-flex print:hidden items-center gap-1.5 px-2 py-1 rounded-md text-xs font-sans text-muted hover:text-accent hover:bg-surface-soft transition-colors border border-transparent hover:border-line-strong select-none"
    >
      <FullscreenIcon width="14" height="14" aria-hidden="true"><path d="M8 12h8" /></FullscreenIcon>
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
