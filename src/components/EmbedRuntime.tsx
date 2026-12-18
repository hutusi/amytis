'use client';

import { useEffect, useRef } from 'react';
import { useTheme } from 'next-themes';

/** The `postMessage` type a demo listens for to follow the site theme (docs/EMBEDS.md). */
export const EMBED_THEME_MESSAGE = 'amytis:theme';

export type EmbedTheme = 'light' | 'dark';

// A demo sized in vh units would grow with every fit; stop it here.
const MAX_AUTO_HEIGHT = 10000;

/** The demo's document when it is same-origin and reachable, else null. */
function sameOriginDocument(iframe: HTMLIFrameElement): Document | null {
  try {
    return iframe.contentDocument;
  } catch {
    return null;
  }
}

/**
 * Tell one embed the site theme: `data-theme` on the iframe element (a
 * same-origin demo that loads after this runs can read
 * `window.frameElement.dataset.theme` before its first paint) and on the
 * demo's `<html>`, plus a `postMessage` that also reaches cross-origin and
 * sandboxed demos. A demo that reads none of them is left as it is.
 */
export function syncEmbedTheme(iframe: HTMLIFrameElement, theme: EmbedTheme) {
  iframe.dataset.theme = theme;
  const root = sameOriginDocument(iframe)?.documentElement;
  if (root) root.dataset.theme = theme;
  try {
    iframe.contentWindow?.postMessage({ type: EMBED_THEME_MESSAGE, theme }, '*');
  } catch {
    // A window mid-navigation can refuse messages; the next load resends.
  }
}

/**
 * Keep a same-origin iframe as tall as its content, from each load on.
 * Returns the cleanup. A cross-origin demo, or one sandboxed without
 * `allow-same-origin` (an opaque origin), keeps its authored height: its
 * document is out of reach. A sandbox with `allow-same-origin` keeps the
 * site's origin, so it fits like any local demo. A demo that navigates to
 * an unreachable page gets the authored height back, rather than keeping
 * its last fit.
 */
export function fitEmbedHeight(iframe: HTMLIFrameElement): () => void {
  // The height the page rendered with (the authored `height`), before any fit.
  const authoredHeight = iframe.style.height;
  let observer: ResizeObserver | undefined;

  const attach = () => {
    observer?.disconnect();
    observer = undefined;
    const doc = sameOriginDocument(iframe);
    const root = doc?.documentElement;
    if (!doc || !root) {
      iframe.style.height = authoredHeight;
      return;
    }
    // A lazy iframe shows the initial about:blank until it loads: there is
    // nothing to fit yet, and its empty body is not the demo being short.
    if (doc.URL === 'about:blank') return;
    const fit = () => {
      // The <html> box is the content's height (body margins included) unless
      // the demo pins it to the viewport; the body's scrollHeight adds content
      // that overflows it. Zero means the document isn't laid out.
      const height = Math.ceil(Math.max(root.offsetHeight, doc.body?.scrollHeight ?? 0));
      if (height <= 0) return;
      iframe.style.height = `${Math.min(height, MAX_AUTO_HEIGHT)}px`;
    };
    // The demo's own ResizeObserver: one from this window may not see layout
    // in another document.
    const Observer = (doc.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver ?? globalThis.ResizeObserver;
    if (Observer) {
      observer = new Observer(fit);
      observer.observe(root);
      if (doc.body) observer.observe(doc.body);
    }
    fit();
  };

  attach();
  iframe.addEventListener('load', attach);
  return () => {
    iframe.removeEventListener('load', attach);
    observer?.disconnect();
    // Undo the fit: a remount (React Strict Mode mounts effects twice) must
    // read the authored height again, not this run's fitted one.
    iframe.style.height = authoredHeight;
  };
}

/**
 * The iframes this runtime owns: those whose nearest demo figure is its own.
 * A demo figure nested inside another has its own runtime; two runtimes on
 * one iframe would each remember a different "authored" height.
 */
function figureFrames(marker: HTMLElement | null): HTMLIFrameElement[] {
  const figure = marker?.closest('figure[data-embed]');
  if (!figure) return [];
  return Array.from(figure.querySelectorAll('iframe')).filter((iframe) => iframe.closest('figure[data-embed]') === figure);
}

/**
 * The interactive layer of a local embed figure (rehype-embeds), loaded on
 * demand by EmbedControls: theme sync for every iframe in the figure, and
 * auto-height for those marked `data-autoheight`.
 */
export default function EmbedRuntime() {
  const markerRef = useRef<HTMLSpanElement>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    if (resolvedTheme !== 'dark' && resolvedTheme !== 'light') return;
    const theme: EmbedTheme = resolvedTheme;
    const cleanups = figureFrames(markerRef.current).map((iframe) => {
      const sync = () => syncEmbedTheme(iframe, theme);
      sync();
      iframe.addEventListener('load', sync);
      return () => iframe.removeEventListener('load', sync);
    });
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [resolvedTheme]);

  useEffect(() => {
    const cleanups = figureFrames(markerRef.current)
      .filter((iframe) => iframe.hasAttribute('data-autoheight'))
      .map(fitEmbedHeight);
    return () => cleanups.forEach((cleanup) => cleanup());
  }, []);

  return <span ref={markerRef} hidden data-embed-runtime="" />;
}
