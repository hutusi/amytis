'use client';

import { useState, type ComponentProps } from 'react';
import Link from 'next/link';

/**
 * A link that prefetches its page once the reader shows interest: hover,
 * keyboard focus or touch. Next's <Link> prefetches as soon as it scrolls
 * into view, about three requests a link on a static export, so a page of
 * cards downloads dozens of pages nobody opens.
 *
 * For cards, list rows and tag chips, whose number grows with the content,
 * and for the desktop menu, the footer and the "All …" links on the home
 * page: they are in view on every visit, closed dropdowns included, and
 * fetched the code of 15 other pages.
 * Breadcrumbs, previous/next, pagination, main buttons and the open phone
 * menu keep <Link>: there are few of them and they are likely to be followed.
 */
export default function IntentLink({
  onMouseEnter,
  onFocus,
  onTouchStart,
  href,
  ...props
}: Omit<ComponentProps<typeof Link>, 'prefetch' | 'href'> & { href: string }) {
  // The page the reader showed interest in, not just that they did: a list
  // that is shuffled or filtered may reuse this link for another page.
  const [intentHref, setIntentHref] = useState<string | null>(null);
  return (
    <Link
      {...props}
      href={href}
      // null is Next's default: the link is in view, so it prefetches at once.
      prefetch={intentHref === href ? null : false}
      onMouseEnter={(event) => {
        setIntentHref(href);
        onMouseEnter?.(event);
      }}
      onFocus={(event) => {
        setIntentHref(href);
        onFocus?.(event);
      }}
      onTouchStart={(event) => {
        setIntentHref(href);
        onTouchStart?.(event);
      }}
    />
  );
}
