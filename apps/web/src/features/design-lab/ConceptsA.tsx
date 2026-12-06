import { ArrowDownRight, ArrowUpRight, BookOpen, CandlestickChart, Command, Home, MessagesSquare, Search, UserRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { course, daysLeft, discussions, ago, greeting, member, sessions, trades, type SampleTrade } from './sample';

const Dir = ({ t, className = '' }: { t: SampleTrade; className?: string }) => {
  const Icon = t.direction === 'long' ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-1 font-semibold ${t.direction === 'long' ? 'c-long' : 'c-short'} ${className}`}>
      <Icon aria-hidden className="size-3.5" />{t.direction === 'long' ? 'Long' : 'Short'}
    </span>
  );
};

// ============================================================ A · Ticket Desk
// Sidebar app. The ticket is the hero; other open calls sit in a rail and swap into it.
export function TicketDesk() {
  const open = trades.filter((t) => daysLeft(t.expiresAt) > 0);
  const [selected, setSelected] = useState(open[0]!.id);
  const t = open.find((x) => x.id === selected)!;
  const left = daysLeft(t.expiresAt);
  const nav = [['Home', Home], ['Learning', BookOpen], ['Trades', CandlestickChart], ['Community', MessagesSquare], ['Account', UserRound]] as const;

  return (
    <div className="c-bg min-h-dvh md:grid md:grid-cols-[220px_1fr]">
      <aside className="c-surface c-line hidden border-r px-4 py-6 md:block">
        <p className="font-bricolage mb-6 text-lg font-bold">DrieNova</p>
        <nav aria-label="Concept A navigation" className="space-y-0.5">
          {nav.map(([label, Icon], i) => (
            <a key={label} href="#" onClick={(e) => e.preventDefault()} aria-current={i === 0 ? 'page' : undefined}
              className={`flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm ${i === 0 ? 'c-soft c-accent font-semibold' : 'c-muted'}`}>
              <Icon aria-hidden className="size-4" />{label}
            </a>
          ))}
        </nav>
      </aside>
      <main className="mx-auto w-full max-w-5xl px-5 py-8 md:px-10">
        <h1 className="font-bricolage text-3xl font-semibold tracking-tight">{greeting()}, {member.name}</h1>
        <p className="c-muted mt-1">{open.length} calls in your feed. Your membership renews in {daysLeft(member.membershipEnds)} days.</p>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <article aria-labelledby="desk-ticket" className="c-surface c-line self-start overflow-hidden rounded-2xl border">
            <div className="flex items-start justify-between p-6">
              <div>
                <p className="c-muted text-sm">{ago(t.publishedAt)} · {t.timeframe}</p>
                <h2 id="desk-ticket" className="font-jb mt-1 text-3xl font-semibold">{t.instrument}</h2>
              </div>
              <Dir t={t} className="text-sm" />
            </div>
            <dl className="font-jb c-line mx-6 grid grid-cols-[1fr_1fr_1fr] gap-x-4 border-y border-dashed py-4 text-sm">
              <div><dt className="c-muted text-xs">Entry</dt><dd className="mt-1 text-lg">{t.entry}</dd></div>
              <div><dt className="c-muted text-xs">Target{t.targets.length > 1 ? 's' : ''}</dt>{t.targets.map((x) => <dd key={x} className="c-long mt-1 text-lg">{x}</dd>)}</div>
              <div><dt className="c-muted text-xs">Stop</dt><dd className="c-short mt-1 text-lg">{t.stop}</dd></div>
            </dl>
            <p className="px-6 py-5 leading-relaxed">{t.rationale}</p>
            {t.update && <p className="c-soft mx-6 mb-5 rounded-lg px-4 py-3 text-sm"><strong>{t.update.label}.</strong> {t.update.text}</p>}
            <div className="perforated" aria-hidden style={{ backgroundImage: 'radial-gradient(circle at 6px 50%, var(--c-bg) 4px, transparent 4.5px)' }} />
            <div className="px-6 pb-5 pt-2">
              <div className="c-muted flex justify-between text-xs"><span>In the feed</span><span>{left} days left</span></div>
              <div className="c-soft mt-2 h-1.5 rounded-full" role="meter" aria-label="Time left in feed" aria-valuenow={Math.round((left / 30) * 100)} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full" style={{ width: `${(left / 30) * 100}%`, background: 'var(--c-accent)' }} />
              </div>
            </div>
          </article>

          <div className="space-y-6">
            <section aria-labelledby="desk-next" className="c-surface c-line rounded-2xl border p-6">
              <h2 id="desk-next" className="text-base font-semibold">Up next in {course.title}</h2>
              <p className="mt-3 text-lg">{course.next.title}</p>
              <p className="c-muted text-sm">{course.next.minutes} min · lesson {course.completed + 1} of {course.total}</p>
              <button type="button" className="c-btn mt-4 min-h-11 cursor-pointer px-4 text-sm font-medium">Continue lesson</button>
            </section>
            <section aria-labelledby="desk-rail">
              <h2 id="desk-rail" className="mb-2 text-base font-semibold">Open calls</h2>
              <ul className="space-y-2">
                {open.map((x) => (
                  <li key={x.id}>
                    <button type="button" onClick={() => setSelected(x.id)} aria-pressed={x.id === selected}
                      className={`c-surface c-line flex min-h-12 w-full cursor-pointer items-center justify-between rounded-xl border px-4 text-left text-sm ${x.id === selected ? 'ring-2' : ''}`}
                      style={x.id === selected ? { ['--tw-ring-color' as string]: 'var(--c-accent)' } : undefined}>
                      <span className="font-jb font-medium">{x.instrument}</span><Dir t={x} /><span className="c-muted">{daysLeft(x.expiresAt)}d</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </main>
      <MobileTabs label="Concept A mobile navigation" items={nav.map(([l, I]) => [l, I])} />
    </div>
  );
}

/** Bottom tab bar below md, for concepts whose desktop nav is a sidebar or rail. */
function MobileTabs({ label, items }: { label: string; items: (readonly [string, typeof Home])[] }) {
  return (
    <nav aria-label={label} className="c-surface c-line sticky bottom-0 z-30 grid border-t md:hidden" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
      {items.map(([l, Icon], i) => (
        <a key={l} href="#" onClick={(e) => e.preventDefault()} aria-current={i === 0 ? 'page' : undefined}
          className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${i === 0 ? 'c-accent font-semibold' : 'c-muted'}`}>
          <Icon aria-hidden className="size-5" />{l}
        </a>
      ))}
    </nav>
  );
}

// ============================================================ B · Session Clock
// Organised by the trading day in Manila time. The hero is a 24-hour session strip with a
// live "now" line; calls are pinned to the session they were made for.
function manilaHour(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', hour: 'numeric', minute: 'numeric', hour12: false }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === 'hour')!.value);
  const m = Number(parts.find((p) => p.type === 'minute')!.value);
  return h + m / 60;
}

export function SessionClock() {
  const [now, setNow] = useState(manilaHour());
  const [session, setSession] = useState<'All' | SampleTrade['session']>('All');
  useEffect(() => { const id = setInterval(() => setNow(manilaHour()), 60_000); return () => clearInterval(id); }, []);
  const START = 6; // strip covers 06:00 → 06:00 next day (PHT)
  const pos = (h: number) => (((h - START + 24) % 24) / 24) * 100;
  const active = sessions.filter((s) => { const n = now < START ? now + 24 : now; return n >= s.startsPHT && n < s.endsPHT; }).map((s) => s.name);
  const list = trades.filter((t) => daysLeft(t.expiresAt) > 0 && (session === 'All' || t.session === session));
  const hh = `${String(Math.floor(now)).padStart(2, '0')}:${String(Math.round((now % 1) * 60)).padStart(2, '0')}`;

  const upcoming = [...sessions].sort((a, b) => ((a.startsPHT - now + 24) % 24) - ((b.startsPHT - now + 24) % 24))[0]!.name;

  return (
    <div className="c-bg min-h-dvh">
      <header className="c-line border-b">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-2 px-5 py-3">
          <p className="font-semibold">DrieNova</p>
          <nav aria-label="Concept B navigation" className="flex gap-5 overflow-x-auto text-sm">
            {['Today', 'Academy', 'Calls', 'Community'].map((l, i) => (
              <a key={l} href="#" onClick={(e) => e.preventDefault()} aria-current={i === 0 ? 'page' : undefined}
                className={`py-2 ${i === 0 ? 'font-semibold' : 'c-muted'}`} style={i === 0 ? { boxShadow: 'inset 0 -2px 0 var(--c-accent)' } : undefined}>{l}</a>
            ))}
          </nav>
          <p className="font-plexmono c-muted ml-auto text-sm">{hh} PHT</p>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8">
        <h1 className="text-2xl font-semibold">{active.length ? `${active.join(' and ')} ${active.length > 1 ? 'are' : 'is'} open` : 'Markets are between sessions'}</h1>
        <p className="c-muted mt-1">Times shown in Manila. Calls are pinned to the session they were written for.</p>

        <section aria-label="Trading sessions today" className="mt-6">
          <div className="c-surface c-line relative h-28 overflow-hidden border c-radius">
            {sessions.map((s, i) => {
              const l = pos(s.startsPHT); const w = ((s.endsPHT - s.startsPHT) / 24) * 100;
              return (
                <div key={s.name} className="absolute flex items-start px-2 pt-1 text-xs font-medium"
                  style={{ left: `${l}%`, width: `${Math.min(w, 100 - l)}%`, top: `${12 + i * 28}px`, height: 22, background: 'var(--c-soft)', borderLeft: '2px solid var(--c-accent)' }}>
                  {s.name}
                </div>
              );
            })}
            {trades.filter((t) => daysLeft(t.expiresAt) > 0).map((t, _, open) => {
              // Dots sit mid-session, side by side, clear of the session label.
              const s = sessions.find((x) => x.name === t.session)!;
              const nth = open.filter((o) => o.session === t.session).indexOf(t);
              return <span key={t.id} title={t.instrument} className="absolute size-2 rounded-full" style={{ left: `calc(${pos((s.startsPHT + Math.min(s.endsPHT, 30)) / 2)}% + ${nth * 12}px)`, top: 12 + sessions.indexOf(s) * 28 + 7, background: t.direction === 'long' ? 'var(--c-long)' : 'var(--c-short)' }} />;
            })}
            <div aria-hidden className="absolute bottom-0 top-0 w-px" style={{ left: `${pos(now)}%`, background: 'var(--c-ink)' }} />
            <div className="font-plexmono c-muted absolute bottom-1 left-0 right-0 flex justify-between px-2 text-[11px]" aria-hidden>
              {[6, 10, 14, 18, 22, 2].map((h) => <span key={h}>{String(h).padStart(2, '0')}:00</span>)}
            </div>
          </div>
        </section>

        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_320px]">
          <section aria-labelledby="clock-calls">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="clock-calls" className="text-lg font-semibold">Calls in the feed</h2>
              <div role="radiogroup" aria-label="Filter by session" className="c-line flex border text-sm c-radius">
                {(['All', 'Asia', 'London', 'New York'] as const).map((s) => (
                  <button key={s} role="radio" aria-checked={session === s} type="button" onClick={() => setSession(s)}
                    className={`min-h-10 cursor-pointer px-3 ${session === s ? 'c-btn' : 'c-muted'}`}>{s}</button>
                ))}
              </div>
            </div>
            <table className="mt-4 w-full text-left text-sm">
              <caption className="sr-only">Open calls</caption>
              <thead className="c-muted c-line border-b text-xs"><tr><th className="py-2 font-medium">Market</th><th className="font-medium">Side</th><th className="font-medium">Entry</th><th className="hidden font-medium sm:table-cell">Target</th><th className="hidden font-medium sm:table-cell">Stop</th><th className="font-medium text-right">Left</th></tr></thead>
              <tbody>
                {list.map((t) => (
                  <tr key={t.id} className="c-line border-b align-top">
                    <td className="py-3"><span className="font-plexmono font-medium">{t.instrument}</span><span className="c-muted block text-xs">{t.session} · {t.timeframe}</span></td>
                    <td className="py-3"><Dir t={t} /></td>
                    <td className="font-plexmono py-3">{t.entry}</td>
                    <td className="font-plexmono c-long hidden py-3 sm:table-cell">{t.targets[0]}</td>
                    <td className="font-plexmono c-short hidden py-3 sm:table-cell">{t.stop}</td>
                    <td className="font-plexmono py-3 text-right">{daysLeft(t.expiresAt)}d</td>
                  </tr>
                ))}
                {list.length === 0 && <tr><td colSpan={6} className="c-muted py-6">No calls for this session in the feed.</td></tr>}
              </tbody>
            </table>
          </section>
          <aside className="space-y-4">
            <section className="c-surface c-line border p-5 c-radius" aria-labelledby="clock-lesson">
              <h2 id="clock-lesson" className="text-sm font-semibold">Before {upcoming} opens</h2>
              <p className="mt-2">{course.next.title}</p>
              <p className="c-muted text-sm">{course.next.minutes} minutes · {course.title}</p>
              <button type="button" className="c-btn mt-4 min-h-11 w-full cursor-pointer text-sm font-medium">Watch now</button>
            </section>
            <p className="c-muted text-sm">{course.completed} of {course.total} lessons done. Membership renews in {daysLeft(member.membershipEnds)} days.</p>
          </aside>
        </div>
      </main>
    </div>
  );
}

// ============================================================ C · Ledger
// Keyboard-first list and detail. Everything new is one chronological ledger; ⌘K jumps anywhere.
type Row = { id: string; kind: 'Call' | 'Update' | 'Lesson' | 'Discussion'; title: string; meta: string; at: string; body: string; trade?: SampleTrade };

export function Ledger() {
  const rows = useMemo<Row[]>(() => [
    ...trades.filter((t) => daysLeft(t.expiresAt) > 0).map((t) => ({ id: t.id, kind: 'Call' as const, title: `${t.instrument} ${t.direction}`, meta: `${daysLeft(t.expiresAt)}d left`, at: t.publishedAt, body: t.rationale, trade: t })),
    ...trades.filter((t) => t.update).map((t) => ({ id: `${t.id}-u`, kind: 'Update' as const, title: `${t.instrument}: ${t.update!.label}`, meta: t.update!.label, at: t.update!.at, body: t.update!.text, trade: t })),
    { id: 'lesson', kind: 'Lesson' as const, title: course.next.title, meta: `${course.next.minutes} min`, at: new Date(Date.now() - 3_600_000).toISOString(), body: `Next in ${course.title}. Lesson ${course.completed + 1} of ${course.total}.` },
    ...discussions.map((d) => ({ id: d.id, kind: 'Discussion' as const, title: d.body.slice(0, 60) + '…', meta: `${d.replies} replies`, at: d.at, body: `${d.author} in ${d.space}: ${d.body}` })),
  ].sort((a, b) => b.at.localeCompare(a.at)), []);
  const [index, setIndex] = useState(0);
  const [palette, setPalette] = useState(false);
  const [query, setQuery] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  const row = rows[index]!;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const move = (d: number) => {
    const next = Math.min(rows.length - 1, Math.max(0, index + d));
    setIndex(next);
    (listRef.current?.querySelectorAll('[role="option"]')[next] as HTMLElement | undefined)?.focus();
  };
  const results = rows.filter((r) => r.title.toLowerCase().includes(query.toLowerCase()) || r.kind.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="c-bg min-h-dvh md:grid md:grid-cols-[64px_minmax(0,1fr)]">
      <nav aria-label="Concept C navigation" className="c-line hidden flex-col items-center gap-1 border-r py-4 md:flex">
        {[['Home', Home], ['Learn', BookOpen], ['Calls', CandlestickChart], ['Talk', MessagesSquare]].map(([l, I], i) => {
          const Icon = I as typeof Home;
          return <a key={l as string} href="#" onClick={(e) => e.preventDefault()} aria-current={i === 0 ? 'page' : undefined} className={`flex w-14 flex-col items-center gap-1 rounded-lg py-2 text-[11px] ${i === 0 ? 'c-soft font-semibold' : 'c-muted'}`}><Icon aria-hidden className="size-4" />{l as string}</a>;
        })}
      </nav>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_420px]">
        <section aria-labelledby="ledger-h" className="c-line min-w-0 lg:border-r">
          <div className="c-line flex items-center justify-between border-b px-5 py-3">
            <h1 id="ledger-h" className="text-sm font-semibold">Since you were last here <span className="c-muted font-normal">· {rows.length}</span></h1>
            <button type="button" onClick={() => setPalette(true)} className="c-line c-muted inline-flex min-h-9 cursor-pointer items-center gap-2 border px-3 text-xs c-radius">
              <Search aria-hidden className="size-3.5" /> Jump to <kbd className="font-geistmono inline-flex items-center"><Command aria-hidden className="size-3" />K</kbd>
            </button>
          </div>
          <ul ref={listRef} role="listbox" aria-label="Activity" aria-activedescendant={`row-${row.id}`} className="divide-y" style={{ borderColor: 'var(--c-line)' }}
            onKeyDown={(e) => { if (['ArrowDown', 'j'].includes(e.key)) { e.preventDefault(); move(1); } if (['ArrowUp', 'k'].includes(e.key)) { e.preventDefault(); move(-1); } }}>
            {rows.map((r, i) => (
              <li key={r.id} id={`row-${r.id}`} role="option" aria-selected={i === index} tabIndex={i === index ? 0 : -1} onClick={() => setIndex(i)}
                className={`grid cursor-pointer grid-cols-[84px_1fr_auto] items-center gap-3 px-5 py-3 text-sm ${i === index ? 'c-soft' : ''}`} style={{ borderColor: 'var(--c-line)' }}>
                <span className="c-muted text-xs">{r.kind}</span>
                <span className="truncate">{r.trade && r.kind === 'Call' ? <><span className="font-geistmono">{r.trade.instrument}</span> <Dir t={r.trade} className="text-xs" /></> : r.title}</span>
                <span className="font-geistmono c-muted text-xs">{ago(r.at)}</span>
              </li>
            ))}
          </ul>
          <p className="c-muted px-5 py-3 text-xs">Use ↑ ↓ or j k to move. Sample data.</p>
        </section>
        <section aria-label="Detail" aria-live="polite" className="p-6">
          <p className="c-muted text-xs">{row.kind} · {ago(row.at)}</p>
          <h2 className="mt-1 text-xl font-semibold">{row.trade && row.kind === 'Call' ? row.trade.instrument : row.title}</h2>
          {row.trade && row.kind === 'Call' && (
            <dl className="font-geistmono c-line mt-4 divide-y border-y text-sm" style={{ borderColor: 'var(--c-line)' }}>
              {[['Side', <Dir key="d" t={row.trade} />], ['Entry', row.trade.entry], ['Targets', <span key="t" className="c-long">{row.trade.targets.join(', ')}</span>], ['Stop', <span key="s" className="c-short">{row.trade.stop}</span>], ['In feed', `${daysLeft(row.trade.expiresAt)} days left`]].map(([k, v]) => (
                <div key={k as string} className="flex justify-between py-2" style={{ borderColor: 'var(--c-line)' }}><dt className="c-muted">{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
          )}
          <p className="mt-4 leading-relaxed">{row.body}</p>
          <button type="button" className="c-btn mt-6 min-h-10 cursor-pointer px-4 text-sm font-medium">{row.kind === 'Lesson' ? 'Start lesson' : row.kind === 'Discussion' ? 'Open thread' : 'Open call'}</button>
        </section>
      </div>
      <MobileTabs label="Concept C mobile navigation" items={[['Home', Home], ['Learn', BookOpen], ['Calls', CandlestickChart], ['Talk', MessagesSquare]]} />

      {palette && (
        <div role="dialog" aria-modal="true" aria-label="Jump to" className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[15vh]" onClick={() => setPalette(false)}>
          <div className="c-surface c-line w-full max-w-lg border shadow-xl c-radius" onClick={(e) => e.stopPropagation()}>
            <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setPalette(false); if (e.key === 'Enter' && results[0]) { setIndex(rows.indexOf(results[0])); setPalette(false); } }}
              placeholder="Search calls, lessons, threads…" aria-label="Search" className="c-line w-full border-b bg-transparent px-4 py-3 text-base outline-none" />
            <ul className="max-h-72 overflow-auto py-1 text-sm">
              {results.map((r) => (
                <li key={r.id}><button type="button" onClick={() => { setIndex(rows.indexOf(r)); setPalette(false); }} className="flex min-h-10 w-full cursor-pointer items-center gap-3 px-4 text-left hover:opacity-80"><span className="c-muted w-20 text-xs">{r.kind}</span>{r.title}</button></li>
              ))}
              {results.length === 0 && <li className="c-muted px-4 py-3">No matches.</li>}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
