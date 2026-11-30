import { describe, test, expect } from 'bun:test';
import { render, screen } from '@testing-library/react';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { LanguageProvider } from '@/components/LanguageProvider';
import Footer from '@/components/Footer';

const stubRouter: AppRouterInstance = {
  push: () => {}, replace: () => {}, prefetch: () => Promise.resolve(), back: () => {}, forward: () => {}, refresh: () => {},
  bfcacheId: 'test',
};

function Page({ twinnedPaths }: { twinnedPaths?: Record<string, string[]> }) {
  return (
    <AppRouterContext.Provider value={stubRouter}>
      <PathnameContext.Provider value="/">
        <LanguageProvider twinnedPaths={twinnedPaths}>
          <Footer />
        </LanguageProvider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}

const classes = (el: HTMLElement) => el.className.split(/\s+/);

// The repo config has two locales, so the footer always renders the slot; the
// switch inside it decides whether there is anything to show. happy-dom does
// no layout, so these pin the classes that keep an empty slot out of the row.
describe('footer language switch', () => {
  test('with no translated pages, the slot is empty and the separator hides with it', () => {
    render(<Page />);
    const slot = screen.getByTestId('footer-language-slot');
    const separator = screen.getByTestId('footer-language-separator');
    expect(slot.childNodes.length).toBe(0);
    expect(classes(slot)).toEqual(expect.arrayContaining(['peer', 'contents']));
    expect(classes(separator)).toContain('peer-empty:hidden');
    // peer-empty works through the ~ combinator: the separator must follow the slot.
    expect(slot.nextElementSibling).toBe(separator);
  });

  test('with a translated page, the switch renders inside the slot', () => {
    render(<Page twinnedPaths={{ zh: ['/'] }} />);
    const slot = screen.getByTestId('footer-language-slot');
    expect(slot.querySelectorAll('button').length).toBeGreaterThan(0);
  });
});
