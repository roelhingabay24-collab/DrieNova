import { useEffect, useRef, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router';
import './lab.css';
import { Ledger, SessionClock, TicketDesk } from './ConceptsA';
import { CommunityFloor, MorningBrief } from './ConceptsB';

export const concepts = [
  { id: 'desk', label: 'A · Ticket Desk', note: 'Sidebar app. Today’s call is the hero, as a perforated ticket.', View: TicketDesk },
  { id: 'clock', label: 'B · Session Clock', note: 'The day in Manila time. Calls pinned to their session.', View: SessionClock },
  { id: 'ledger', label: 'C · Ledger', note: 'Keyboard-first list and detail. Ctrl/⌘K to jump.', View: Ledger },
  { id: 'brief', label: 'D · Morning Brief', note: 'One reading column, a dated brief. Step back through the 30 days.', View: MorningBrief },
  { id: 'floor', label: 'E · Community Floor', note: 'Spaces, one mixed feed, personal context on the right.', View: CommunityFloor },
] as const;
type ConceptId = (typeof concepts)[number]['id'];

/**
 * Design exploration only. Every number, name and call on this page is SAMPLE DATA.
 * Not linked from the product; reachable at /design-lab in dev or when VITE_DESIGN_LAB=true.
 */
export function DesignLabPage() {
  const [params, setParams] = useSearchParams();
  const current = (concepts.find((c) => c.id === params.get('concept'))?.id ?? 'desk') as ConceptId;
  const dark = params.get('theme') === 'dark';
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const active = concepts.find((c) => c.id === current)!;

  useEffect(() => { document.title = `${active.label} · Design lab · DrieNova`; }, [active.label]);

  // Functional update: rapid key presses must not read a stale URL from the previous render.
  const set = (patch: Record<string, string>) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(patch).forEach(([k, v]) => next.set(k, v));
      return next;
    }, { replace: true });
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    // Move from the focused tab (the source of truth for roving focus), not from render state.
    const focused = tabs.current.indexOf(e.target as HTMLButtonElement);
    const i = focused >= 0 ? focused : concepts.findIndex((c) => c.id === current);
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? concepts.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const n = (to + concepts.length) % concepts.length;
    set({ concept: concepts[n]!.id });
    tabs.current[n]?.focus();
  };

  return (
    <div className={`lab ${dark ? 'dark' : ''}`}>
      <div className="sticky top-0 z-40 border-b border-neutral-300 bg-neutral-100 text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm">
          <p className="font-semibold">Design lab <span className="font-normal text-neutral-600 dark:text-neutral-400">· member home · sample data</span></p>
          <div role="tablist" aria-label="Concepts" onKeyDown={onKey} className="flex gap-1 overflow-x-auto">
            {concepts.map((c, i) => (
              <button key={c.id} ref={(el) => { tabs.current[i] = el; }} type="button" role="tab" id={`tab-${c.id}`} aria-controls="concept-panel"
                aria-selected={c.id === current} tabIndex={c.id === current ? 0 : -1} onClick={() => set({ concept: c.id })}
                className={`min-h-9 shrink-0 cursor-pointer rounded-md px-3 ${c.id === current ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900' : 'text-neutral-700 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-800'}`}>
                {c.label}
              </button>
            ))}
          </div>
          <button type="button" aria-pressed={dark} onClick={() => set({ theme: dark ? 'light' : 'dark' })}
            className="ml-auto min-h-9 cursor-pointer rounded-md border border-neutral-300 px-3 dark:border-neutral-700">{dark ? 'Dark' : 'Light'} theme</button>
        </div>
        <p className="px-4 pb-2 text-xs text-neutral-600 dark:text-neutral-400">{active.note}</p>
      </div>
      <div id="concept-panel" role="tabpanel" aria-labelledby={`tab-${current}`} data-concept={current} key={current}>
        <active.View />
      </div>
    </div>
  );
}
