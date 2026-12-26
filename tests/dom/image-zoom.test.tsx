import { beforeAll, describe, test, expect, mock } from 'bun:test';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import ImageZoom from '@/components/ImageZoom';
import { LanguageProvider } from '@/components/LanguageProvider';
import { ImmersiveReadingProvider, useImmersiveReading } from '@/components/ImmersiveReadingProvider';

// happy-dom's <dialog> only toggles `open`: no native Escape handling, top
// layer or ::backdrop. The component handles Escape itself, so these tests
// exercise the real code path; the top layer is checked in a browser.

function renderZoom() {
  render(
    <LanguageProvider>
      <ImageZoom />
    </LanguageProvider>,
  );
}

const zoomDialog = () => document.querySelector<HTMLDialogElement>('dialog[data-image-zoom="true"]');

/** Click an image and wait for its dialog. */
async function open(img: Element): Promise<HTMLDialogElement> {
  fireEvent.click(img);
  return waitFor(() => {
    const dialog = zoomDialog();
    expect(dialog?.open).toBe(true);
    return dialog!;
  }, { timeout: 4000 });
}

/** Before saying that nothing opened: a dialog shows a moment after its click, loaded or not. */
const settle = () => act(() => new Promise<void>(resolve => { setTimeout(resolve, 50); }));

/** A content image as the renderers emit it, optionally inside a wrapper. */
function contentImage(wrapper?: string, attrs = 'data-zoomable="true"'): HTMLImageElement {
  const host = document.createElement('div');
  const img = `<img src="/images/photo-1920.webp" alt="A photo" ${attrs}>`;
  host.innerHTML = wrapper ? wrapper.replace('IMG', img) : img;
  document.body.appendChild(host);
  return host.querySelector('img')!;
}

// The dialog loads on first use. Compiled here, so that a busy machine can't time a
// test out while it waits for that.
beforeAll(async () => {
  await import('@/components/ImageZoomDialog');
});

describe('ImageZoom', () => {
  test('nothing is on the page until an image is opened', async () => {
    renderZoom();
    const img = contentImage();
    fireEvent.pointerOver(img);
    await settle();
    expect(zoomDialog()).toBeNull();
  });

  test('a click on a marked image opens it full size and locks the page', async () => {
    renderZoom();
    const dialog = await open(contentImage());

    expect(dialog.getAttribute('aria-label')).toBe('A photo');
    expect(dialog.querySelector('img')!.getAttribute('src')).toBe('http://localhost:3000/images/photo-1920.webp');
    expect(document.documentElement.style.overflow).toBe('hidden');
  });

  test('Escape closes it without reaching window listeners, and unlocks the page', async () => {
    renderZoom();
    document.documentElement.style.overflow = 'clip';
    const dialog = await open(contentImage());
    const windowKeydown = mock(() => {});
    window.addEventListener('keydown', windowKeydown);
    try {
      fireEvent.keyDown(dialog, { key: 'Escape' });
    } finally {
      window.removeEventListener('keydown', windowKeydown);
    }

    expect(dialog.open).toBe(false);
    expect(windowKeydown).not.toHaveBeenCalled();
    expect(document.documentElement.style.overflow).toBe('clip');
    expect(zoomDialog()).toBeNull();
  });

  test('the close button and a click on the backdrop close it, and it opens again', async () => {
    renderZoom();
    const img = contentImage();
    await open(img);
    fireEvent.click(screen.getByRole('button', { name: 'Close image' }));
    expect(zoomDialog()).toBeNull();

    fireEvent.click(await open(img));
    expect(zoomDialog()).toBeNull();
  });

  test('linked, diagram, unmarked and modified clicks are left alone', async () => {
    renderZoom();
    fireEvent.click(contentImage('<a href="/elsewhere/">IMG</a>'));
    fireEvent.click(contentImage('<div class="mermaid">IMG</div>'));
    fireEvent.click(contentImage(undefined, ''));
    fireEvent.click(contentImage(), { ctrlKey: true });
    fireEvent.click(contentImage(), { button: 1 });
    await settle();
    expect(zoomDialog()).toBeNull();
  });

  test('falls back to the image the page loaded when the full-size one fails', async () => {
    renderZoom();
    const img = contentImage();
    Object.defineProperty(img, 'currentSrc', { value: 'http://localhost:3000/images/photo.webp' });
    const zoomed = (await open(img)).querySelector('img')!;
    fireEvent.error(zoomed);
    expect(zoomed.getAttribute('src')).toBe('http://localhost:3000/images/photo.webp');
  });

  const onPage = (pathname: string) => (
    <PathnameContext.Provider value={pathname}>
      <LanguageProvider>
        <ImageZoom />
      </LanguageProvider>
    </PathnameContext.Provider>
  );

  test('an open image closes when the page changes, and stays closed on the way back', async () => {
    document.documentElement.style.overflow = 'clip';
    const { rerender } = render(onPage('/posts/a/'));
    const img = contentImage();
    await open(img);

    rerender(onPage('/posts/'));
    expect(zoomDialog()).toBeNull();
    expect(document.documentElement.style.overflow).toBe('clip');
    rerender(onPage('/posts/a/'));
    expect(zoomDialog()).toBeNull();

    // The new page can open its own.
    await open(img);
  });

  test('an image clicked just before the page changes does not open on the next one', async () => {
    const { rerender } = render(onPage('/posts/a/'));
    const img = contentImage();
    act(() => {
      img.click();
      rerender(onPage('/posts/'));
    });
    await settle();
    expect(zoomDialog()).toBeNull();
  });

  test('Escape in the lightbox leaves the immersive reader open', async () => {
    function Reader() {
      const { enabled, enter } = useImmersiveReading();
      return <button onClick={enter}>{enabled ? 'reading' : 'enter'}</button>;
    }
    render(
      <LanguageProvider>
        <ImmersiveReadingProvider>
          <Reader />
        </ImmersiveReadingProvider>
        <ImageZoom />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'enter' }));
    const dialog = await open(contentImage());
    fireEvent.keyDown(dialog, { key: 'Escape' });

    expect(dialog.open).toBe(false);
    expect(screen.getByRole('button', { name: 'reading' })).toBeTruthy();
  });
});
