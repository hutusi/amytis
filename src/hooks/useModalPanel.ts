import { useEffect, useEffectEvent, type RefObject } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ModalPanelOptions {
  isOpen: boolean;
  onClose: () => void;
  /** The button that opens and closes the panel. It stays reachable while open. */
  toggleRef: RefObject<HTMLElement | null>;
  panelRef: RefObject<HTMLElement | null>;
}

/**
 * Makes the mobile menu behave like a modal panel while it is open: body
 * scroll is locked, the page behind it is inert, Tab cycles within the toggle
 * and the panel, focus moves into the panel, and Escape closes it and returns
 * focus to the toggle.
 */
export function useModalPanel({ isOpen, onClose, toggleRef, panelRef }: ModalPanelOptions) {
  // An Effect Event, so a new onClose doesn't run the effect again and pull
  // focus back to the first link.
  const close = useEffectEvent(onClose);

  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = 'hidden';
    const background = [document.getElementById('main-content'), document.querySelector('[data-site-footer]')];
    background.forEach((el) => el?.setAttribute('inert', ''));
    panelRef.current?.querySelector<HTMLElement>('a[href], button')?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') {
        // Keep Tab inside the open menu: the toggle (so it can be closed)
        // plus the panel's controls. The page behind is inert, but the
        // other navbar controls aren't, and focus must not slip out to them.
        const toggle = toggleRef.current;
        const panel = panelRef.current;
        if (!toggle || !panel) return;
        const cycle = [toggle, ...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
        const index = cycle.indexOf(document.activeElement as HTMLElement);
        const next = index === -1
          ? (event.shiftKey ? cycle.length - 1 : 0)
          : (index + (event.shiftKey ? cycle.length - 1 : 1)) % cycle.length;
        event.preventDefault();
        cycle[next].focus();
        return;
      }
      if (event.key !== 'Escape') return;
      close();
      toggleRef.current?.focus();
    };
    // The panel, backdrop and toggle are all md:hidden. If the viewport grows
    // past md while open (rotating a phone to landscape), close the menu, or
    // the page would stay inert and scroll-locked with no visible control.
    const desktop = window.matchMedia('(min-width: 768px)');
    const onBreakpoint = (event: MediaQueryListEvent) => {
      if (event.matches) close();
    };
    document.addEventListener('keydown', onKeyDown);
    desktop.addEventListener('change', onBreakpoint);
    return () => {
      document.body.style.overflow = '';
      background.forEach((el) => el?.removeAttribute('inert'));
      document.removeEventListener('keydown', onKeyDown);
      desktop.removeEventListener('change', onBreakpoint);
    };
  }, [isOpen, toggleRef, panelRef]);
}
