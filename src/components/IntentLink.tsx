'use client';

import { useState, type ComponentProps } from 'react';
import Link from 'next/link';

/**
 * A link that prefetches its page once the reader shows interest: hover,
 * keyboard focus or touch. Next's <Link> prefetches as soon as it scrolls
 * into view, about three requests a link on a static export, so a page of
 * cards downloads dozens of pages nobody opens.
 *
 * For cards, list rows and tag chips, whose number grows with the content.
 * Navigation (navbar, breadcrumbs, previous/next, pagination, main buttons)
 * keeps <Link>: there are few of them and they are likely to be followed.
 */
export default function IntentLink({
  onMouseEnter,
  onFocus,
  onTouchStart,
  ...props
}: Omit<ComponentProps<typeof Link>, 'prefetch'>) {
  const [intent, setIntent] = useState(false);
  return (
    <Link
      {...props}
      // null is Next's default: the link is in view, so it prefetches at once.
      prefetch={intent ? null : false}
      onMouseEnter={(event) => {
        setIntent(true);
        onMouseEnter?.(event);
      }}
      onFocus={(event) => {
        setIntent(true);
        onFocus?.(event);
      }}
      onTouchStart={(event) => {
        setIntent(true);
        onTouchStart?.(event);
      }}
    />
  );
}
