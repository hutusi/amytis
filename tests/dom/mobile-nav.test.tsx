import { describe, test, expect } from 'bun:test';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { LanguageProvider } from '@/components/LanguageProvider';
import Navbar from '@/components/Navbar';

const stubRouter: AppRouterInstance = {
  push: () => {}, replace: () => {}, prefetch: () => Promise.resolve(), back: () => {}, forward: () => {}, refresh: () => {},
  bfcacheId: 'test',
};

const NONE: { name: string; slug: string }[] = [];

function Page({ pathname, seriesList = NONE }: { pathname: string; seriesList?: typeof NONE }) {
  return (
    <AppRouterContext.Provider value={stubRouter}>
      <PathnameContext.Provider value={pathname}>
        <LanguageProvider>
          <Navbar seriesList={seriesList} booksList={NONE} />
          <main id="main-content"><button type="button">behind</button></main>
          <footer data-site-footer>footer</footer>
        </LanguageProvider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}

const toggle = () => screen.getByRole('button', { name: /open menu|close menu/i });

describe('mobile navigation menu', () => {
  test('opens as a panel: focus moves in, the page behind is inert, aria-controls is wired', () => {
    render(<Page pathname="/" />);
    fireEvent.click(toggle());
    const panel = screen.getByTestId('mobile-nav-panel');
    expect(toggle().getAttribute('aria-controls')).toBe(panel.id);
    expect(panel.contains(document.activeElement)).toBe(true);
    expect(document.getElementById('main-content')!.hasAttribute('inert')).toBe(true);
    expect(document.querySelector('[data-site-footer]')!.hasAttribute('inert')).toBe(true);
  });

  test('Escape closes it, restores focus to the toggle and the page', () => {
    render(<Page pathname="/" />);
    fireEvent.click(toggle());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('mobile-nav-panel')).toBeNull();
    expect(document.activeElement).toBe(toggle());
    expect(document.getElementById('main-content')!.hasAttribute('inert')).toBe(false);
  });

  test('a route change (e.g. browser Back) closes it', () => {
    const { rerender } = render(<Page pathname="/" />);
    fireEvent.click(toggle());
    expect(screen.getByTestId('mobile-nav-panel')).toBeTruthy();
    act(() => rerender(<Page pathname="/posts/" />));
    expect(screen.queryByTestId('mobile-nav-panel')).toBeNull();
  });

  test('crossing the md breakpoint while open closes it and releases the page', () => {
    // A phone rotated to landscape: the md:hidden panel and toggle vanish.
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener: (_: string, cb: (event: MediaQueryListEvent) => void) => listeners.add(cb),
      removeEventListener: (_: string, cb: (event: MediaQueryListEvent) => void) => listeners.delete(cb),
      addListener() {}, removeListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      render(<Page pathname="/" />);
      fireEvent.click(toggle());
      expect(document.getElementById('main-content')!.hasAttribute('inert')).toBe(true);
      act(() => listeners.forEach((cb) => cb({ matches: true } as MediaQueryListEvent)));
      expect(screen.queryByTestId('mobile-nav-panel')).toBeNull();
      expect(document.getElementById('main-content')!.hasAttribute('inert')).toBe(false);
      expect(document.body.style.overflow).toBe('');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  test('Tab and Shift+Tab stay within the toggle and the open panel', () => {
    render(<Page pathname="/" />);
    fireEvent.click(toggle());
    const panel = screen.getByTestId('mobile-nav-panel');
    const items = [toggle(), ...panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')];
    expect(items.length).toBeGreaterThan(2);

    // From the last panel control, Tab wraps to the toggle instead of the
    // search/theme buttons that follow in the DOM.
    items[items.length - 1].focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(toggle());

    // Shift+Tab from the toggle wraps to the last panel control.
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(items[items.length - 1]);

    // Tab from the toggle enters the panel.
    toggle().focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(panel.contains(document.activeElement)).toBe(true);
  });

  test('the bar and the panel show the same items', () => {
    render(<Page pathname="/" seriesList={[{ name: 'Weekly', slug: 'weekly' }]} />);
    fireEvent.click(toggle());
    const labels = (testId: string) =>
      [...screen.getByTestId(testId).querySelectorAll('a[href], button')].map((el) => el.textContent).filter(Boolean);
    const inBar = labels('desktop-nav');
    // Submenus are closed in the panel; the bar keeps theirs in the DOM.
    expect(labels('mobile-nav-panel').length).toBeGreaterThan(3);
    expect(labels('mobile-nav-panel').filter((label) => !inBar.includes(label))).toEqual([]);
  });

  test('opening a submenu shows its links and leaves the focus where it is', () => {
    render(<Page pathname="/" seriesList={[{ name: 'Weekly', slug: 'weekly' }]} />);
    fireEvent.click(toggle());
    const panel = within(screen.getByTestId('mobile-nav-panel'));
    expect(panel.queryByRole('link', { name: 'Weekly' })).toBeNull();

    const expand = panel.getByRole('button', { name: /series/i });
    expand.focus();
    fireEvent.click(expand);
    expect(panel.getByRole('link', { name: 'Weekly' }).getAttribute('href')).toBe('/series/weekly');
    expect(document.activeElement).toBe(panel.getByRole('button', { name: /series/i }));

    // One submenu at a time.
    fireEvent.click(panel.getByRole('button', { name: /more/i }));
    expect(panel.queryByRole('link', { name: 'Weekly' })).toBeNull();
  });

  test('an empty language switch leaves no box behind (single-language sites)', () => {
    // No locale has twinned pages here, so LanguageSwitch renders nothing.
    // happy-dom computes no Tailwind layout, so pin the classes that keep the
    // empty slots out of layout: a block slot would be an empty flex item and
    // double the gap between Search and the theme toggle; the mobile slot would
    // leave a bordered strip at the bottom of the panel.
    render(<Page pathname="/" />);
    const navSlot = screen.getByTestId('nav-language-slot');
    expect(navSlot.childElementCount).toBe(0);
    expect(navSlot.className.split(/\s+/)).toContain('sm:contents');
    expect(navSlot.className).not.toMatch(/\bsm:(block|flex|inline)/);

    fireEvent.click(toggle());
    const mobileSlot = screen.getByTestId('mobile-language-slot');
    expect(mobileSlot.childNodes.length).toBe(0);
    expect(mobileSlot.className.split(/\s+/)).toContain('empty:hidden');
  });
});
