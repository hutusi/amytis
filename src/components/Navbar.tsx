'use client';

import { useState, useEffect, useRef } from 'react';
import { featureLabelKey, visibleNavItems } from '@/lib/nav';
import Link from 'next/link';
import IntentLink from './IntentLink';
import { siteConfig } from '../../site.config';
import type { NavChildItem, NavItem as ConfigNavItem } from '../../site.config';
import ThemeToggle from './ThemeToggle';
import LanguageSwitch from './LanguageSwitch';
import Search from '@/components/Search';
import NavDropdown, { type NavDropdownProps, type NavMenuItem } from './NavDropdown';
import NavAccordion from './NavAccordion';
import { useLanguage } from '@/components/LanguageProvider';
import { useModalPanel } from '@/hooks/useModalPanel';
import { useRenderedPathname } from '@/hooks/useRenderedPathname';
import { resolveLocaleValue } from '@/lib/i18n';
import { getBookUrl, getSeriesUrl, splitLocaleFromPath } from '@/lib/urls';
import { localeStickyHref } from '@/lib/locale-urls';
import { scrollBehavior } from '@/lib/scroll-utils';
import { TranslationKey } from '@/i18n/translations';

interface NavItem {
  name: string;
  slug: string;
}

interface NavbarProps {
  seriesList?: NavItem[];
  booksList?: NavItem[];
}

type NavSubmenu = Pick<NavDropdownProps, 'items' | 'footer' | 'align' | 'panelClassName'>;

interface NavEntry {
  key: string;
  label: string;
  /** Unset when the item only opens a submenu. */
  href?: string;
  active: boolean;
  external: boolean;
  submenu?: NavSubmenu;
  toggleLabels: Pick<NavDropdownProps, 'expandLabel' | 'collapseLabel'>;
}

/**
 * One entry without a submenu. `as` is how it prefetches: the desktop bar is
 * in view on every page, so its links wait for intent; the mobile panel's
 * exist only once the reader has opened the menu.
 */
function NavLink({ entry, as: PageLink, className, onClick }: { entry: NavEntry; as: typeof Link | typeof IntentLink; className: string; onClick?: () => void }) {
  const { label, href = '', external } = entry;
  if (!external) return <PageLink href={href} className={className} onClick={onClick}>{label}</PageLink>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className} onClick={onClick}>
      {label}
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="opacity-70">
        <path d="M7 17l9.2-9.2M17 17V7H7" />
      </svg>
    </a>
  );
}

export default function Navbar({ seriesList = [], booksList = [] }: NavbarProps) {
  const { t, tWith, language, twinnedPaths } = useLanguage();
  // Rendered from the pathname (active item, home scroll), so it must match
  // the HTML while hydrating the fallback 404 page.
  const pathname = useRenderedPathname();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  // Close the menu on any route change (link click, browser back/forward).
  // Adjusting state during render on a changed input is the React-sanctioned
  // alternative to a set-state-in-effect.
  const [menuPathname, setMenuPathname] = useState(pathname);
  if (pathname !== menuPathname) {
    setMenuPathname(pathname);
    if (isMenuOpen) setIsMenuOpen(false);
    if (openDropdown !== null) setOpenDropdown(null);
  }

  const getLabel = (name: string, url: string): string => {
    const featureKey = featureLabelKey(url);
    if (featureKey && siteConfig.features?.[featureKey]?.name) {
      return resolveLocaleValue(siteConfig.features[featureKey].name, language);
    }
    const key = name.toLowerCase() as TranslationKey;
    const translated = t(key);
    return translated !== key ? translated : name;
  };

  // Active-state compares the UNPREFIXED form so /zh/posts/… activates "Posts".
  const { path: unprefixedPath } = splitLocaleFromPath(pathname ?? '/');

  function isActive(url: string): boolean {
    if (!url) return false;
    if (url === '/') return unprefixedPath === '/';
    // Segment-aware prefix match: '/posts' must not claim '/posts-archive'.
    return unprefixedPath === url || unprefixedPath.startsWith(url + '/');
  }

  /**
   * Locale-sticky navigation: on a locale-prefixed page, section links stay in
   * that locale when the section exists there (per the twin manifest);
   * otherwise they fall back to the unprefixed surface. Dropdown entries link
   * default-tree entities and stay unprefixed on purpose.
   */
  const localeConfig = {
    locales: siteConfig.i18n.enabled ? siteConfig.i18n.locales : [],
    defaultLocale: siteConfig.i18n.defaultLocale,
  };
  function navHref(url: string): string {
    return localeStickyHref(url, language, twinnedPaths, localeConfig);
  }

  // Scroll-aware transparency
  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 8);
    handleScroll(); // sync with scroll position at mount (e.g. after refresh while scrolled)
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  function closeMenu() {
    setIsMenuOpen(false);
    setOpenDropdown(null);
  }

  useModalPanel({ isOpen: isMenuOpen, onClose: closeMenu, toggleRef: menuButtonRef, panelRef: menuPanelRef });

  const seriesItems: NavMenuItem[] = seriesList.map((s) => ({
    key: s.slug,
    href: getSeriesUrl(s.slug),
    label: s.name,
  }));
  const booksItems: NavMenuItem[] = booksList.map((b) => ({
    key: b.slug,
    href: getBookUrl(b.slug),
    label: b.name,
  }));
  const childItems = (children: NavChildItem[]): NavMenuItem[] =>
    children.map((child) => ({
      key: child.url,
      href: child.external ? child.url : navHref(child.url),
      label: getLabel(child.name, child.url),
      external: child.external,
      dividerBefore: child.dividerBefore,
    }));

  /** Series and books list their featured entries; items with children list those. */
  function submenuOf(item: ConfigNavItem): NavSubmenu | undefined {
    const listPanel = 'min-w-[200px] max-h-[70vh] overflow-y-auto';
    if (item.url === '/series' && seriesItems.length > 0) {
      return { items: seriesItems, footer: { href: navHref('/series'), label: `${t('all_series')} →` }, panelClassName: listPanel };
    }
    if (item.url === '/books' && booksItems.length > 0) {
      return { items: booksItems, footer: { href: navHref('/books'), label: `${t('all_books')} →` }, panelClassName: listPanel };
    }
    if (item.children && item.children.length > 0) {
      return { items: childItems(item.children), align: 'right', panelClassName: 'min-w-[160px]' };
    }
  }

  // Each item once, for the desktop bar and the mobile panel to draw.
  const entries: NavEntry[] = visibleNavItems(siteConfig.nav).map((item) => {
    const label = getLabel(item.name, item.url);
    const submenu = submenuOf(item);
    // An item with children ("More") only opens its menu, and is active when one of them is.
    const grouping = submenu && !submenu.footer;
    return {
      key: item.url || item.name,
      label,
      href: grouping ? undefined : navHref(item.url),
      active: grouping ? !!item.children?.some((child) => isActive(child.url)) : isActive(item.url),
      external: !!item.external,
      submenu,
      toggleLabels: {
        expandLabel: tWith('nav_expand_submenu', { name: label }),
        collapseLabel: tWith('nav_collapse_submenu', { name: label }),
      },
    };
  });

  return (
    <nav
      data-site-nav
      className={`fixed top-0 left-0 w-full z-50 border-b transition-all duration-300 select-none ${
      isScrolled
        ? 'border-line bg-background/90 backdrop-blur-md shadow-sm'
        : 'border-transparent bg-transparent'
    }`}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <Link
          href={navHref('/')}
          onClick={pathname === '/' ? (e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); window.scrollTo({ top: 0, behavior: scrollBehavior() }); } } : undefined}
          className="flex items-center gap-3 min-w-0 text-xl font-serif font-bold text-heading hover:text-accent transition-colors duration-200"
        >
          {siteConfig.logo?.src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={siteConfig.logo.src}
              alt=""
              className="h-8 w-auto shrink-0"
            />
          ) : (
            <svg
              viewBox="0 0 32 32"
              className="w-8 h-8 shrink-0 text-accent"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M16 4 L7 28" />
              <path d="M16 4 L25 28" />
              <path d="M11.5 18 H 20.5" />
              <path d="M20.5 18 Q 26 14 26 8 Q 23 12 20.5 18" fill="currentColor" stroke="none" />
            </svg>
          )}
          <span className="truncate">{resolveLocaleValue(siteConfig.title, language)}</span>
        </Link>

        <div className="flex items-center gap-4 md:gap-6 shrink-0">
          <div className="hidden md:flex items-center gap-6" data-testid="desktop-nav">
            {entries.map((entry) => entry.submenu ? (
              <NavDropdown
                key={entry.key}
                label={entry.label}
                href={entry.href}
                active={entry.active}
                {...entry.submenu}
                {...entry.toggleLabels}
              />
            ) : (
              <NavLink
                key={entry.key}
                entry={entry}
                as={IntentLink}
                className={`text-sm font-sans font-medium no-underline transition-colors duration-200 flex items-center gap-1 ${
                  entry.active ? 'text-accent' : 'text-foreground/80 hover:text-heading'
                }`}
              />
            ))}
          </div>
          <div className="w-px h-4 bg-surface-raised mx-1 hidden md:block"></div>
          {/* Hamburger button - mobile only */}
          <button
            ref={menuButtonRef}
            className="md:hidden p-3 -mr-3 text-foreground/80 hover:text-heading transition-colors"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            aria-label={isMenuOpen ? t('nav_close_menu') : t('nav_open_menu')}
            aria-expanded={isMenuOpen}
            aria-controls="mobile-nav-panel"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {isMenuOpen ? (
                <>
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </>
              ) : (
                <>
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </>
              )}
            </svg>
          </button>
          <Search />
          {/* display:contents, not block: when LanguageSwitch renders nothing
              (single-language site) the slot must not become an empty flex
              item, or the cluster's gap doubles between Search and the theme
              toggle. */}
          <span className="hidden sm:contents" data-testid="nav-language-slot"><LanguageSwitch /></span>
          <ThemeToggle />
        </div>
      </div>

      {/* Mobile menu panel */}
      {isMenuOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 top-16 bg-background/60 backdrop-blur-sm md:hidden"
            onClick={() => closeMenu()}
          />
          {/* Menu */}
          <div
            ref={menuPanelRef}
            id="mobile-nav-panel"
            className="md:hidden absolute top-16 left-0 w-full bg-background/95 backdrop-blur-md border-b border-line shadow-lg animate-slide-down"
            data-testid="mobile-nav-panel"
          >
            <div className="max-w-6xl mx-auto px-6 py-4 flex flex-col gap-1">
              {entries.map((entry) => entry.submenu ? (
                <NavAccordion
                  key={entry.key}
                  label={entry.label}
                  href={entry.href}
                  active={entry.active}
                  items={entry.submenu.items}
                  footer={entry.submenu.footer}
                  isOpen={openDropdown === entry.key}
                  onToggle={() => setOpenDropdown(openDropdown === entry.key ? null : entry.key)}
                  onNavigate={closeMenu}
                  {...entry.toggleLabels}
                />
              ) : (
                <NavLink
                  key={entry.key}
                  entry={entry}
                  as={Link}
                  className={`flex items-center gap-2 px-3 py-3 text-base font-sans font-medium rounded-lg no-underline transition-colors ${
                    entry.active ? 'text-accent' : 'text-foreground/80 hover:text-accent hover:bg-surface-soft'
                  }`}
                  onClick={closeMenu}
                />
              ))}
              {/* empty:hidden drops the bordered strip when LanguageSwitch renders nothing. */}
              <div className="empty:hidden mt-2 pt-3 border-t border-line px-3" data-testid="mobile-language-slot">
                <LanguageSwitch />
              </div>
            </div>
          </div>
        </>
      )}
    </nav>
  );
}
