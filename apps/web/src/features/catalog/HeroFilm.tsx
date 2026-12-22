import { useEffect, useRef, useState } from 'react';
import { HERO_FILM, TALL_FILM } from './media';

/** The film plays only for people who have not asked for less motion or less data. */
function filmAllowed() {
  if (typeof matchMedia === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !net?.saveData && !/2g/.test(net?.effectiveType ?? '');
}

type FilmProps = { film: NonNullable<typeof HERO_FILM> };

/**
 * The hero's background film. The poster is a normal responsive image, so it paints first, costs no layout shift, and
 * is all that loads with reduced motion, data saver or a blocked autoplay. The video is added after the page has
 * loaded, fades in once it is really playing, and stops while the hero is off screen or the tab is hidden.
 * No pause button, by owner decision (2026-12-22): an accepted exception to WCAG 2.2.2. Reduced motion is the way to
 * stop it, so never play the film for people who ask for that.
 */
export function HeroFilm({ film }: FilmProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!filmAllowed()) return;
    const start = () => setSrc(matchMedia(TALL_FILM).matches ? film.tall : film.wide);
    if (document.readyState === 'complete') { start(); return; }
    addEventListener('load', start, { once: true });
    return () => removeEventListener('load', start);
  }, [film]);

  useEffect(() => {
    const v = video.current;
    if (!v || !src) return;
    let onScreen = true;
    // React does not write the muted attribute, and browsers only autoplay a video that is muted.
    v.muted = true;
    const sync = () => {
      if (onScreen && !document.hidden) void v.play().catch(() => undefined); // refused: the poster stays
      else v.pause();
    };
    const io = new IntersectionObserver(([e]) => { onScreen = Boolean(e?.isIntersecting); sync(); });
    io.observe(v);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', sync); };
  }, [src]);

  return (
    <div aria-hidden className="absolute inset-0 -z-10 bg-black">
      <picture>
        <source media={TALL_FILM} srcSet={film.posterTall} width={720} height={1280} />
        <img src={film.posterWide} alt="" width={1600} height={900} decoding="async" fetchPriority="high" className="hero-film-fit absolute inset-0 size-full object-cover" />
      </picture>
      {src && (
        <video ref={video} src={src} muted loop playsInline preload="auto" tabIndex={-1} disablePictureInPicture disableRemotePlayback
          onPlaying={() => setShown(true)} onError={() => { setShown(false); setSrc(null); }} data-shown={shown || undefined}
          className="hero-film hero-film-fit absolute inset-0 size-full object-cover" />
      )}
      <div className="hero-film-scrim absolute inset-0" />
    </div>
  );
}
