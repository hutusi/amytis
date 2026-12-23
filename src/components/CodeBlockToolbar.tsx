"use client";

import { useRef, useState } from 'react';
import { useLanguage } from './LanguageProvider';

/**
 * Copy and word-wrap buttons of a code block. Both act on the block they sit
 * in ([data-cb-root]). Copy reads the code from there rather than taking it
 * as a prop: a prop would put every sample in the page a third time (after
 * the HTML and the RSC payload), and it would carry the `// [!code …]`
 * markers the rendered block doesn't show.
 */
export default function CodeBlockToolbar() {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [wrapped, setWrapped] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const getRoot = () => buttonRef.current?.closest<HTMLElement>('[data-cb-root]') ?? null;

  const handleCopy = async () => {
    const code = getRoot()?.querySelector('.shiki code')?.textContent;
    if (code == null) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable (e.g. insecure context); fail silently.
    }
  };

  const handleToggleWrap = () => {
    const next = !wrapped;
    setWrapped(next);
    const root = getRoot();
    if (root) {
      if (next) {
        root.setAttribute('data-wrap', 'true');
      } else {
        root.removeAttribute('data-wrap');
      }
    }
  };

  return (
    <div className="flex items-center gap-3 print:hidden">
      <button
        ref={buttonRef}
        onClick={handleToggleWrap}
        className="text-xs text-muted hover:text-accent transition-colors duration-200 flex items-center gap-1"
        aria-label={wrapped ? t('word_wrap_disable') : t('word_wrap_enable')}
        aria-pressed={wrapped}
        type="button"
      >
        {wrapped ? (
          <>
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 6h18" />
              <path d="M3 12h15a3 3 0 0 1 0 6h-4" />
              <path d="m16 16-2 2 2 2" />
              <path d="M3 18h7" />
            </svg>
            <span>{t('code_wrap')}</span>
          </>
        ) : (
          <>
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 6h18" />
              <path d="M3 12h18" />
              <path d="M3 18h18" />
            </svg>
            <span>{t('code_no_wrap')}</span>
          </>
        )}
      </button>
      <button
        onClick={handleCopy}
        className="text-xs text-muted hover:text-accent transition-colors duration-200 flex items-center gap-1"
        aria-label={t('copy_code')}
        type="button"
      >
        {copied ? (
          <>
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
            <span>{t('code_copied')}</span>
          </>
        ) : (
          <>
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
            <span>{t('code_copy')}</span>
          </>
        )}
      </button>
    </div>
  );
}
