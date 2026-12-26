import { useEffect, useState, type ComponentType } from 'react';

interface OnDemandProps<P extends object> {
  /** Imports the component. The same function on every render. */
  load: () => Promise<{ default: ComponentType<P> }>;
  /** What asks for the component; nothing shows without it. */
  request: object | null;
  props: P;
}

/**
 * A component whose code is downloaded at the first request, for parts that a
 * page works without. A failed download shows nothing, and the next request, a
 * new object, tries again. React.lazy can't do that: it keeps the first outcome
 * until the page is reloaded.
 */
export default function OnDemand<P extends object>({ load, request, props }: OnDemandProps<P>) {
  const [loaded, setLoaded] = useState<{ Component: ComponentType<P> } | null>(null);
  const pending = loaded ? null : request;

  useEffect(() => {
    if (!pending) return;
    let current = true;
    load().then(
      (module) => {
        if (current) setLoaded({ Component: module.default });
      },
      () => {},
    );
    return () => {
      current = false;
    };
  }, [pending, load]);

  return loaded && request ? <loaded.Component {...props} /> : null;
}
