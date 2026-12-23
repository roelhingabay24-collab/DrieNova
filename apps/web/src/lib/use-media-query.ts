import { useSyncExternalStore } from 'react';

/** Subscribes to a media query; used to render one view instead of hiding a duplicate. */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (cb) => { const mq = matchMedia(query); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb); },
    () => matchMedia(query).matches,
    () => false,
  );
}
