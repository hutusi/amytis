'use client';

import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { usePathname } from 'next/navigation';
import type { ImageZoomDialogProps, ZoomedImage } from '@/components/ImageZoomDialog';

/** Images the renderers marked (rehype-zoomable-images). */
const ZOOMABLE = 'img[data-zoomable="true"]';
/** Never zoom from inside these, marked or not: the click belongs to them. */
const OWNS_CLICKS = 'a, .mermaid';

const isZoomable = (target: EventTarget | null): target is HTMLImageElement =>
  target instanceof HTMLImageElement && target.matches(ZOOMABLE) && !target.closest(OWNS_CLICKS);

function NoDialog() {
  return null;
}

// Mounted on every page, and most have no image to open, so the dialog loads
// on demand. A failed download leaves the image as it is on the page.
const loadDialog = () => import('@/components/ImageZoomDialog');
const ImageZoomDialog = lazy<ComponentType<ImageZoomDialogProps>>(() => loadDialog().catch(() => ({ default: NoDialog })));

/**
 * Lightbox for content images, mounted once in the root layout. One
 * delegated click listener opens any marked image in a modal <dialog>
 * (ImageZoomDialog).
 *
 * Images aren't focusable, so this is a pointer enhancement; the dialog
 * itself is fully keyboard-operable once open.
 *
 * The layout outlives the page, so each page gets a zoom of its own: an image
 * that is open, or whose dialog is still loading, goes when its page does.
 */
export default function ImageZoom() {
  return <PageImageZoom key={usePathname()} />;
}

function PageImageZoom() {
  const [zoomed, setZoomed] = useState<ZoomedImage | null>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!isZoomable(target)) return;
      event.preventDefault();
      // `src` is the largest variant the optimizer emitted (srcset picks a
      // smaller one for the page); `currentSrc` is what actually loaded.
      setZoomed({ src: target.src, fallback: target.currentSrc || target.src, alt: target.alt });
    };
    // A mouse reaches the image, and a finger lands on it, before the click:
    // time to have the dialog ready.
    const onPointerOver = (event: Event) => {
      if (isZoomable(event.target)) loadDialog().catch(() => {});
    };
    document.addEventListener('click', onClick);
    document.addEventListener('pointerover', onPointerOver, { passive: true });
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('pointerover', onPointerOver);
    };
  }, []);

  if (!zoomed) return null;
  return (
    <Suspense fallback={null}>
      <ImageZoomDialog zoomed={zoomed} onClose={() => setZoomed(null)} />
    </Suspense>
  );
}
