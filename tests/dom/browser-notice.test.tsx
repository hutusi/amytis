import { afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import BrowserDetectionBanner from '@/components/BrowserDetectionBanner';
import { LanguageProvider } from '@/components/LanguageProvider';

const DISMISSED_KEY = 'browser-warning-dismissed';

function renderBanner() {
  return render(
    <LanguageProvider>
      <BrowserDetectionBanner updateUrl="https://example.com/update" />
    </LanguageProvider>,
  );
}

// happy-dom makes a new CSS object on every read, so the global is replaced.
const realCss = Object.getOwnPropertyDescriptor(globalThis, 'CSS')!;
const browserWith = (supports: (value: string) => boolean) =>
  Object.defineProperty(globalThis, 'CSS', { configurable: true, value: { supports: (_property: string, value: string) => supports(value) } });

// The notice loads on first use. Compiled here, so that a busy machine can't time a
// test out while it waits for that.
beforeAll(async () => {
  await import('@/components/OutdatedBrowserNotice');
});

describe('outdated browser notice', () => {
  afterEach(() => {
    Object.defineProperty(globalThis, 'CSS', realCss);
    localStorage.removeItem(DISMISSED_KEY);
  });

  test('an old browser gets the notice with its update link, and dismissing it lasts', async () => {
    // The colors are oklch(), so without it nothing looks right.
    browserWith((value) => !value.startsWith('oklch'));
    const { unmount } = renderBanner();
    const notice = await waitFor(() => screen.getByRole('alert'), { timeout: 4000 });
    expect(notice.querySelector('a')!.getAttribute('href')).toBe('https://example.com/update');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).toBeNull();
    unmount();

    const { container } = renderBanner();
    expect(container.innerHTML).toBe('');
  });

  test('a current browser gets nothing', () => {
    browserWith(() => true);
    expect(renderBanner().container.innerHTML).toBe('');
  });
});
