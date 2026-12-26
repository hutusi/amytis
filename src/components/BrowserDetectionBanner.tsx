'use client';

import { lazy, Suspense, useState, useSyncExternalStore, type ComponentType } from 'react';
import type { OutdatedBrowserNoticeProps } from '@/components/OutdatedBrowserNotice';

const DISMISSED_KEY = 'browser-warning-dismissed';

function isOutdatedBrowser(): boolean {
  // Detect Internet Explorer
  if (/MSIE|Trident/.test(navigator.userAgent)) return true;

  // CSS custom properties (Chrome 49+, Firefox 31+, Safari 9.1+)
  if (!('CSS' in window) || !CSS.supports('color', 'var(--x)')) return true;

  // CSS oklch() — required by Tailwind CSS v4 color system (Chrome 111+, Firefox 113+, Safari 15.4+)
  // Note: CSS.supports() only handles property-value declarations, not at-rules,
  // so @layer cannot be tested here. oklch already sets a higher minimum than @layer anyway.
  if (!CSS.supports('color', 'oklch(0.5 0.1 0)')) return true;

  return false;
}

function subscribe() {
  return () => {};
}

function getSnapshot(): boolean {
  try {
    if (localStorage.getItem(DISMISSED_KEY)) return false;
  } catch {
    // localStorage unavailable (private browsing, sandboxed iframe, etc.)
    return false;
  }
  return isOutdatedBrowser();
}

function getServerSnapshot(): boolean {
  return false;
}

function NoNotice() {
  return null;
}

// The check runs on every page, but few browsers fail it, so only those load
// the notice.
const OutdatedBrowserNotice = lazy<ComponentType<OutdatedBrowserNoticeProps>>(() =>
  import('@/components/OutdatedBrowserNotice').catch(() => ({ default: NoNotice })),
);

export default function BrowserDetectionBanner({ updateUrl }: { updateUrl?: string }) {
  const isOutdated = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [dismissed, setDismissed] = useState(false);

  if (!isOutdated || dismissed) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Ignore — dismissal works for current session via state
    }
    setDismissed(true);
  };

  return (
    <Suspense fallback={null}>
      <OutdatedBrowserNotice updateUrl={updateUrl} onDismiss={dismiss} />
    </Suspense>
  );
}
