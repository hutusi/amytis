import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, useTheme } from 'next-themes';
import EmbedRuntime, { EMBED_THEME_MESSAGE, fitEmbedHeight, syncEmbedTheme } from '@/components/EmbedRuntime';

// happy-dom loads no iframe documents and has no layout, so each test hands
// the iframe a fake window and (when same-origin) a detached document whose
// <html> reports a height, and drives a fake ResizeObserver.

let observerCallback: (() => void) | null = null;
const observed: Element[] = [];
class FakeResizeObserver {
  constructor(cb: () => void) {
    observerCallback = cb;
  }
  observe(target: Element) {
    observed.push(target);
  }
  disconnect() {
    observed.length = 0;
  }
  unobserve() {}
}
const originalRO = globalThis.ResizeObserver;

interface FakeFrame {
  doc: Document | null;
  postMessage: ReturnType<typeof mock>;
}

const frames = new WeakMap<HTMLIFrameElement, FakeFrame>();
const contentDocument = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentDocument');
const contentWindow = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');

/** The fake an iframe gets on first access: same-origin by default. */
let nextFrame: () => FakeFrame;
function fakeFor(iframe: HTMLIFrameElement): FakeFrame {
  let frame = frames.get(iframe);
  if (!frame) {
    frame = nextFrame();
    frames.set(iframe, frame);
  }
  return frame;
}

/** A loaded same-origin demo; `url: 'about:blank'` is the document a lazy iframe shows before it loads. */
function sameOrigin(height = 0, url = 'http://localhost:3000/posts/x/demo.html'): FakeFrame {
  const doc = document.implementation.createHTMLDocument('demo');
  Object.defineProperty(doc, 'URL', { configurable: true, value: url });
  Object.defineProperty(doc.documentElement, 'offsetHeight', { configurable: true, value: height });
  return { doc, postMessage: mock(() => {}) };
}

function setHeight(frame: FakeFrame, height: number) {
  Object.defineProperty(frame.doc!.documentElement, 'offsetHeight', { configurable: true, value: height });
}

beforeEach(() => {
  observerCallback = null;
  observed.length = 0;
  globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
  nextFrame = () => sameOrigin();
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentDocument', {
    configurable: true,
    get(this: HTMLIFrameElement) {
      return fakeFor(this).doc;
    },
  });
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
    configurable: true,
    get(this: HTMLIFrameElement) {
      return { postMessage: fakeFor(this).postMessage };
    },
  });
});

afterEach(() => {
  globalThis.ResizeObserver = originalRO;
  if (contentDocument) Object.defineProperty(HTMLIFrameElement.prototype, 'contentDocument', contentDocument);
  if (contentWindow) Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', contentWindow);
});

describe('syncEmbedTheme', () => {
  test('stamps a same-origin demo and the iframe, and posts the theme', () => {
    const iframe = document.createElement('iframe');
    const frame = fakeFor(iframe);
    syncEmbedTheme(iframe, 'dark');
    expect(iframe.dataset.theme).toBe('dark');
    expect(frame.doc!.documentElement.dataset.theme).toBe('dark');
    expect(frame.postMessage).toHaveBeenCalledWith({ type: EMBED_THEME_MESSAGE, theme: 'dark' }, '*');
  });

  test('a cross-origin demo only gets the message', () => {
    nextFrame = () => ({ doc: null, postMessage: mock(() => {}) });
    const iframe = document.createElement('iframe');
    syncEmbedTheme(iframe, 'light');
    expect(fakeFor(iframe).postMessage).toHaveBeenCalledWith({ type: EMBED_THEME_MESSAGE, theme: 'light' }, '*');
  });

  test('a document that throws on access is skipped, not fatal', () => {
    const iframe = document.createElement('iframe');
    Object.defineProperty(iframe, 'contentDocument', {
      get() {
        throw new DOMException('Blocked a frame', 'SecurityError');
      },
    });
    expect(() => syncEmbedTheme(iframe, 'dark')).not.toThrow();
  });
});

describe('fitEmbedHeight', () => {
  test('fits the iframe to its content now, on resize and after each load', () => {
    nextFrame = () => sameOrigin(640);
    const iframe = document.createElement('iframe');
    const frame = fakeFor(iframe);
    const cleanup = fitEmbedHeight(iframe);
    expect(iframe.style.height).toBe('640px');
    expect(observed).toContain(frame.doc!.documentElement);

    setHeight(frame, 900);
    observerCallback!();
    expect(iframe.style.height).toBe('900px');

    // A reload brings a new document; the fit follows it.
    frame.doc = sameOrigin(420).doc;
    iframe.dispatchEvent(new Event('load'));
    expect(iframe.style.height).toBe('420px');

    cleanup();
    expect(observed).toHaveLength(0);
  });

  test('waits out the pre-load about:blank, then fits the demo once it loads', () => {
    nextFrame = () => sameOrigin(16, 'about:blank');
    const iframe = document.createElement('iframe');
    iframe.style.height = '480px';
    fitEmbedHeight(iframe);
    expect(iframe.style.height).toBe('480px');
    expect(observerCallback).toBeNull();

    fakeFor(iframe).doc = sameOrigin(300).doc;
    iframe.dispatchEvent(new Event('load'));
    expect(iframe.style.height).toBe('300px');
  });

  test('fits genuinely short content, and caps a runaway height', () => {
    nextFrame = () => sameOrigin(100);
    const iframe = document.createElement('iframe');
    iframe.style.height = '480px';
    fitEmbedHeight(iframe);
    expect(iframe.style.height).toBe('100px');
    setHeight(fakeFor(iframe), 20);
    observerCallback!();
    expect(iframe.style.height).toBe('20px');
    setHeight(fakeFor(iframe), 50000);
    observerCallback!();
    expect(iframe.style.height).toBe('10000px');
  });

  test('a demo that navigates out of reach gets its authored height back', () => {
    nextFrame = () => sameOrigin(1432);
    const iframe = document.createElement('iframe');
    iframe.style.height = '250px';
    const cleanup = fitEmbedHeight(iframe);
    expect(iframe.style.height).toBe('1432px');

    // A cross-origin page: its document is null to us.
    fakeFor(iframe).doc = null;
    iframe.dispatchEvent(new Event('load'));
    expect(iframe.style.height).toBe('250px');
    expect(observed).toHaveLength(0);
    cleanup();
  });

  test('cleanup puts the authored height back, so a remount starts from it', () => {
    // React Strict Mode runs the effect, its cleanup, then the effect again.
    nextFrame = () => sameOrigin(1432);
    const iframe = document.createElement('iframe');
    iframe.style.height = '250px';
    fitEmbedHeight(iframe)();
    expect(iframe.style.height).toBe('250px');

    const cleanup = fitEmbedHeight(iframe);
    expect(iframe.style.height).toBe('1432px');
    fakeFor(iframe).doc = null;
    iframe.dispatchEvent(new Event('load'));
    expect(iframe.style.height).toBe('250px');
    cleanup();
  });

  test('a cross-origin demo keeps its height', () => {
    nextFrame = () => ({ doc: null, postMessage: mock(() => {}) });
    const iframe = document.createElement('iframe');
    iframe.style.height = '480px';
    fitEmbedHeight(iframe)();
    expect(iframe.style.height).toBe('480px');
  });
});

function DarkButton() {
  const { setTheme } = useTheme();
  return <button onClick={() => setTheme('dark')}>dark</button>;
}

describe('EmbedRuntime', () => {
  test('follows the site theme in every iframe of its figure; auto-height only where asked', async () => {
    nextFrame = () => sameOrigin(700);
    render(
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
        <DarkButton />
        <figure data-embed="">
          <div data-embed-frame=""><iframe title="one" data-autoheight="" style={{ height: '480px' }} /></div>
          <div data-embed-frame=""><iframe title="two" style={{ height: '300px' }} /></div>
          <EmbedRuntime />
        </figure>
        <iframe title="outside" />
      </ThemeProvider>,
    );
    const one = screen.getByTitle('one') as HTMLIFrameElement;
    const two = screen.getByTitle('two') as HTMLIFrameElement;
    const outside = screen.getByTitle('outside') as HTMLIFrameElement;

    await waitFor(() => expect(one.dataset.theme).toBe('light'));
    expect(two.dataset.theme).toBe('light');
    expect(outside.dataset.theme).toBeUndefined();
    expect(one.style.height).toBe('700px');
    expect(two.style.height).toBe('300px');

    await act(async () => {
      fireEvent.click(screen.getByText('dark'));
    });
    await waitFor(() => expect(one.dataset.theme).toBe('dark'));
    expect(fakeFor(two).doc!.documentElement.dataset.theme).toBe('dark');
    expect(fakeFor(two).postMessage).toHaveBeenLastCalledWith({ type: EMBED_THEME_MESSAGE, theme: 'dark' }, '*');

    // A demo that loads (or reloads) later hears the current theme again.
    fakeFor(two).postMessage.mockClear();
    two.dispatchEvent(new Event('load'));
    expect(fakeFor(two).postMessage).toHaveBeenCalledWith({ type: EMBED_THEME_MESSAGE, theme: 'dark' }, '*');
  });

  test('a nested demo figure\'s iframe has one owner: its own runtime', async () => {
    nextFrame = () => sameOrigin(700);
    render(
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
        <figure data-embed="">
          <div data-embed-frame=""><iframe title="outer" data-autoheight="" style={{ height: '300px' }} /></div>
          <figure data-embed="">
            <div data-embed-frame=""><iframe title="inner" data-autoheight="" style={{ height: '250px' }} /></div>
            <EmbedRuntime />
          </figure>
          <EmbedRuntime />
        </figure>
      </ThemeProvider>,
    );
    const inner = screen.getByTitle('inner') as HTMLIFrameElement;
    const outer = screen.getByTitle('outer') as HTMLIFrameElement;
    await waitFor(() => expect(inner.dataset.theme).toBe('light'));
    expect(inner.style.height).toBe('700px');
    // One owner each: the inner demo hears the theme as often as the outer
    // one, not twice as often (once from each runtime).
    expect(fakeFor(inner).postMessage.mock.calls.length).toBe(fakeFor(outer).postMessage.mock.calls.length);

    // Out of reach, the inner demo returns to its own authored height, not
    // to a height a second owner would have remembered after the first fit.
    fakeFor(inner).doc = null;
    inner.dispatchEvent(new Event('load'));
    expect(inner.style.height).toBe('250px');
  });
});
