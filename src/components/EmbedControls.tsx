'use client';

import { lazy, Suspense, useSyncExternalStore, type ComponentType } from 'react';

function NoRuntime() {
  return null;
}

// The runtime loads on demand. MarkdownRenderer's client components share
// one chunk per route, so a static import would put it on every article
// page, embed or not; this gate is all those pages carry. A failed download
// leaves the embed as it is without JavaScript: its authored height and the
// demo's own theme.
const EmbedRuntime = lazy<ComponentType>(() =>
  import('@/components/EmbedRuntime').catch(() => ({ default: NoRuntime })),
);

const subscribeNever = () => () => {};

/**
 * Mounts a local embed's theme sync and auto-height (EmbedRuntime) after
 * hydration. The server renders nothing here.
 */
export default function EmbedControls() {
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <EmbedRuntime />
    </Suspense>
  );
}
