import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from './button';

const DESKTOP = '(min-width: 40rem)';
const subscribe = (changed: () => void) => {
  const query = window.matchMedia?.(DESKTOP);
  query?.addEventListener('change', changed);
  return () => query?.removeEventListener('change', changed);
};

/** How many rows a page holds: fewer on phones, until the person picks a number. */
export function usePageSize(phone: number, desktop = phone): [number, (size: number) => void] {
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia?.(DESKTOP).matches ?? true);
  const [chosen, setChosen] = useState<number | null>(null);
  return [chosen ?? (wide ? desktop : phone), setChosen];
}

/** The page of a member list, kept in the address so Back returns to it. Counted from 0; the address counts from 1. */
export function usePageParam(): [number, (page: number) => void] {
  const [params, setParams] = useSearchParams();
  const raw = Number(params.get('page') ?? 1);
  const page = Number.isSafeInteger(raw) && raw > 1 ? raw - 1 : 0;
  const setPage = useCallback((next: number) => {
    setParams((current) => {
      const updated = new URLSearchParams(current);
      if (next > 0) updated.set('page', String(next + 1));
      else updated.delete('page');
      return updated;
    });
    // The buttons are under the list: show the new page from its top. On computers the main panel scrolls, not the window.
    document.getElementById('main')?.scrollTo?.({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [setParams]);
  return [page, setPage];
}

/** One page of a list that is already loaded. A page past the end shows the last one. */
export function pageOf<T>(rows: T[], page: number, size: number) {
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / size) - 1));
  return { rows: rows.slice(current * size, (current + 1) * size), page: current, total: rows.length, hasNext: (current + 1) * size < rows.length };
}

export interface ListPagesProps {
  page: number; hasNext: boolean; onPage: (page: number) => void;
  pages?: number;
  /** With the total and the page size, "1 to 6 of 46 videos" is shown. */
  total?: number | null; size?: number; noun?: string;
  /** Lets people choose the page size (not on phones). */
  sizes?: readonly number[]; onSize?: (size: number) => void;
  label?: string;
}

export function ListPages({ page, hasNext, onPage, pages, total, size, noun = '', sizes, onSize, label = 'List pages' }: ListPagesProps) {
  const counted = total != null && size ? Math.ceil(total / size) : undefined;
  const choice = sizes && onSize && size && total != null && total > Math.min(...sizes);
  if (!page && !hasNext && !choice) return null;
  // Lists without a count fetch one extra row, so only the next page is known.
  const end = Math.max(page + 1 + (hasNext ? 1 : 0), pages ?? counted ?? 0);
  const start = Math.max(0, Math.min(page - 2, end - 5));
  const first = page * (size ?? 0) + 1;
  return (
    <nav aria-label={label} className="mt-4 grid items-center gap-x-4 gap-y-3 border-t border-line pt-4 text-sm text-muted sm:grid-cols-[1fr_auto_1fr]">
      <p className="order-last text-center tabular-nums sm:order-none sm:text-left">{total != null && size && total >= first ? `${first} to ${Math.min(total, first + size - 1)} of ${total} ${noun}`.trim() : ''}</p>
      <div className="flex flex-wrap items-center justify-center gap-1">
        <Button size="sm" variant="secondary" aria-label="Previous" disabled={page === 0} onClick={() => onPage(page - 1)}><ChevronLeft aria-hidden className="size-4" /></Button>
        <span className="sr-only" aria-live="polite">Page {page + 1}</span>
        {Array.from({ length: Math.min(5, end - start) }, (_, i) => start + i).map((n) => (
          <button key={n} type="button" aria-label={`Page ${n + 1}`} aria-current={n === page ? 'page' : undefined}
            className="min-h-10 min-w-9 cursor-pointer rounded-lg px-1 font-medium tabular-nums hover:bg-surface-2 aria-[current=page]:bg-accent aria-[current=page]:text-accent-ink"
            onClick={() => { if (n !== page) onPage(n); }}>{n + 1}</button>
        ))}
        <Button size="sm" variant="secondary" aria-label="Next" disabled={!hasNext} onClick={() => onPage(page + 1)}><ChevronRight aria-hidden className="size-4" /></Button>
      </div>
      {choice ? (
        <label className="hidden items-center justify-end gap-2 sm:flex">Per page
          <select value={size} onChange={(e) => { onSize(Number(e.target.value)); onPage(0); }}
            className="min-h-9 cursor-pointer rounded-md border border-line bg-surface px-2 text-ink outline-none focus-visible:border-accent">
            {[...new Set([...sizes, size])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      ) : <span className="hidden sm:block" />}
    </nav>
  );
}

/**
 * Rows and total of a counted PostgREST page. A page past the end (its last row was just removed) is an error there;
 * here it is an empty page, so Previous still works.
 */
export function readPage<T>({ data, error, count }: { data: unknown; error: { code?: string } | null; count: number | null }): T[] & { total: number | null } {
  if (error && error.code !== 'PGRST103') throw error;
  return Object.assign((data ?? []) as T[], { total: error ? null : count });
}
