'use client';

import type { ComponentProps } from 'react';
import type Link from 'next/link';
import IntentLink from './IntentLink';
import { useLanguage } from './LanguageProvider';
import { localeStickyHref } from '@/lib/locale-urls';
import { siteConfig } from '../../site.config';

const LOCALE_CONFIG = {
  locales: siteConfig.i18n.enabled ? siteConfig.i18n.locales : [],
  defaultLocale: siteConfig.i18n.defaultLocale,
};

/**
 * Locale-sticky internal link for chrome rendered by Server Components
 * (Footer, structural sections): stays in the current locale when the target
 * exists there per the twin manifest, else falls back to the unprefixed
 * surface. A client leaf in the spirit of `T` — the structural component
 * stays on the server; only the href is language-reactive.
 *
 * It fetches its page on intent, as the footer is on every page. A page's own
 * buttons pass `as={Link}` to have theirs ready.
 */
export default function LocaleLink({ href, as: PageLink = IntentLink, ...props }: ComponentProps<typeof IntentLink> & { as?: typeof Link | typeof IntentLink }) {
  const { language, twinnedPaths } = useLanguage();
  return <PageLink href={localeStickyHref(href, language, twinnedPaths, LOCALE_CONFIG)} {...props} />;
}
