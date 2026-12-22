/**
 * The hero's background film: real footage of a trader at his screens at night, five shots that dissolve and loop.
 * Asked for by the owner on 2026-12-22. Licensed Coverr stock (docs/design/hero-film-sources.md), cut by
 * scripts/art/cut-hero-film.mjs. The man is a model, not the instructor or a member: never caption him as one, and
 * never present the charts as DrieNova results. Silent files, so there is nothing to mute.
 *
 * Phones and upright tablets get their own upright cut, so they never download the wide file. Null turns the film off and shows the
 * building image instead.
 */
export const HERO_FILM: { wide: string; tall: string; posterWide: string; posterTall: string } | null = {
  wide: '/media/film/hero-1600.mp4',
  tall: '/media/film/hero-720.mp4',
  posterWide: '/media/film/hero-poster-1600.webp',
  posterTall: '/media/film/hero-poster-720.webp',
};

/** Upright screens narrower than a laptop. Keep .hero-film-scrim in index.css in step with this. */
export const TALL_FILM = '(max-width: 1023px) and (orientation: portrait)';
