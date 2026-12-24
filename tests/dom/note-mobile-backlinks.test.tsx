import { describe, expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { LanguageProvider } from '@/components/LanguageProvider';
import NoteDetailBody from '@/components/page-bodies/NoteDetailBody';

describe('note backlinks on small screens', () => {
  test('renders the backlinks panel below lg', () => {
    const { container } = render(
      <LanguageProvider locale="en">
        <NoteDetailBody locale="en" noteSlug="digital-garden-philosophy" />
      </LanguageProvider>,
    );

    const mobilePanel = [...container.querySelectorAll('.lg\\:hidden')].find((panel) =>
      panel.textContent?.includes('Backlinks'),
    );

    expect(mobilePanel).toBeTruthy();
    expect(mobilePanel?.textContent).toContain('Zettelkasten Method');
  });
});
