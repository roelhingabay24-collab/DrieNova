import { useQuery } from '@tanstack/react-query';
import { Pause, Play } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';

/**
 * One approved piece of community content. Entries live in public/content/wall.json, which the owner
 * edits; see docs/design/wall-of-love.md for the rules. Nothing here is written by us or invented.
 */
export interface WallEntry {
  id: string;
  quote: string;
  name: string;
  /** e.g. "Member since 2026" or "Price Action 101". Never a profit figure. */
  detail?: string;
  /** Optional portrait, a path under /content/wall/. Only with consent that covers the photo. */
  photo?: string;
  /** Where it was said: "Community", "Email", "Survey". */
  source: string;
  /** ISO date it was said. */
  date: string;
  /** The person agreed in writing to be quoted on the website. */
  consent: boolean;
  /** Staff checked that the person is a real member and the words are theirs. */
  verified: boolean;
}

const MAX = 12;

function isEntry(v: unknown): v is WallEntry {
  if (!v || typeof v !== 'object') return false;
  const e = v as Record<string, unknown>;
  return typeof e.id === 'string' && typeof e.quote === 'string' && e.quote.trim() !== '' && typeof e.name === 'string'
    && typeof e.source === 'string' && typeof e.date === 'string' && e.consent === true && e.verified === true
    && (e.detail === undefined || typeof e.detail === 'string')
    && (e.photo === undefined || (typeof e.photo === 'string' && e.photo.startsWith('/content/wall/')));
}

/** Only entries with recorded consent and verification are shown; anything malformed is dropped. */
export function approvedEntries(data: unknown): WallEntry[] {
  const list = data && typeof data === 'object' ? (data as { entries?: unknown }).entries : undefined;
  return Array.isArray(list) ? list.filter(isEntry).slice(0, MAX) : [];
}

export function useWall() {
  return useQuery({
    queryKey: ['wall-of-love'],
    queryFn: async () => {
      const res = await fetch('/content/wall.json', { headers: { accept: 'application/json' } });
      if (!res.ok) return [];
      return approvedEntries(await res.json());
    },
    staleTime: 5 * 60_000,
  });
}

const month = new Intl.DateTimeFormat('en-PH', { month: 'short', year: 'numeric', timeZone: 'Asia/Manila' });

function Avatar({ e }: { e: WallEntry }) {
  if (e.photo) return <img src={e.photo} alt="" width={40} height={40} loading="lazy" className="size-10 shrink-0 rounded-full object-cover grayscale" />;
  const initials = e.name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  return <span aria-hidden className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2 text-[13px] font-semibold">{initials}</span>;
}

function Story({ e, copy = false }: { e: WallEntry; copy?: boolean }) {
  const when = Number.isNaN(Date.parse(e.date)) ? null : month.format(new Date(e.date));
  return (
    <li aria-hidden={copy || undefined} className={cn('w-[19rem] shrink-0 px-5 sm:w-[24rem] sm:px-7', copy && 'marquee-copy')}>
      <figure>
        <blockquote className="hang-punctuation text-[16px] font-medium leading-relaxed text-ink">“{e.quote.trim()}”</blockquote>
        <figcaption className="mt-6 flex items-center gap-3">
          <Avatar e={e} />
          <span className="min-w-0">
            <span className="block text-sm text-ink">{e.name} <span className="text-muted">· Verified member</span></span>
            <span className="block truncate text-[13px] text-muted">{[e.detail, e.source, when].filter(Boolean).join(' · ')}</span>
          </span>
        </figcaption>
      </figure>
    </li>
  );
}

/** One marquee row: the list, then an aria-hidden copy, so the loop has no seam. */
function Row({ list, reverse, seconds }: { list: WallEntry[]; reverse?: boolean; seconds: number }) {
  return (
    <ul className="marquee-track py-6" data-reverse={reverse || undefined} style={{ ['--marquee-s' as string]: `${seconds}s` }}>
      {list.map((e) => <Story key={e.id} e={e} />)}
      {list.map((e) => <Story key={`${e.id}-copy`} e={e} copy />)}
    </ul>
  );
}

/**
 * Stories from members. Renders nothing until there is at least one approved entry. With four or more it
 * runs as two slow rows that stop on hover, on focus or with the pause button; with reduced motion, or
 * fewer entries, it is a still list.
 */
export function WallOfLove({ id = 'stories' }: { id?: string }) {
  const wall = useWall();
  const [paused, setPaused] = useState(false);
  const entries = wall.data ?? [];
  if (entries.length === 0) return null;
  const moving = entries.length >= 4;
  const rows = moving ? [entries.filter((_, i) => i % 2 === 0), entries.filter((_, i) => i % 2 === 1)] : [entries];
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="overflow-hidden border-t border-line py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-4 text-center sm:px-6">
        <h2 id={`${id}-title`} className="font-display text-[2.6rem] font-semibold leading-[0.95] sm:text-6xl">In their words.</h2>
        <p className="mx-auto mt-5 max-w-xl text-[17px] leading-relaxed text-muted">
          Members, quoted with their permission and checked by us. Their experience is their own: it is not typical
          and it is not a promise of results.
        </p>
      </div>
      {moving ? (
        <div className="marquee mt-14" data-paused={paused}>
          {rows.map((r, i) => <Row key={i} list={r} reverse={i === 1} seconds={Math.max(40, r.length * 14)} />)}
          <div className="mx-auto mt-4 flex max-w-6xl justify-center px-4 motion-reduce:hidden">
            <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Play stories' : 'Pause stories'}
              className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink pointer-coarse:min-h-11">
              <span key={paused ? 'play' : 'pause'} className="motion-pop inline-flex">{paused ? <Play aria-hidden className="size-3.5" /> : <Pause aria-hidden className="size-3.5" />}</span>
              {paused ? 'Play' : 'Pause'}
            </button>
          </div>
        </div>
      ) : (
        <ul className="mx-auto mt-14 flex max-w-6xl flex-wrap justify-center gap-y-10 px-4">
          {entries.map((e) => <Story key={e.id} e={e} />)}
        </ul>
      )}
    </section>
  );
}
