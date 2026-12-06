import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Heart, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { ago, course, daysLeft, discussions, greeting, member, trades, type SampleTrade } from './sample';

const Side = ({ t }: { t: SampleTrade }) => {
  const Icon = t.direction === 'long' ? ArrowUpRight : ArrowDownRight;
  return <span className={`inline-flex items-center gap-0.5 font-semibold ${t.direction === 'long' ? 'c-long' : 'c-short'}`}><Icon aria-hidden className="size-3.5" />{t.direction === 'long' ? 'Long' : 'Short'}</span>;
};

// ============================================================ D · Morning Brief
// One reading column, written like a dated brief. Navigation is time: step back through the days
// still inside the 30-day window.
export function MorningBrief() {
  const [offset, setOffset] = useState(0);
  const day = new Date(Date.now() - offset * 86_400_000);
  const dateLabel = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', weekday: 'long', month: 'long', day: 'numeric' }).format(day);
  const sameDay = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000) === offset;
  const calls = trades.filter((t) => sameDay(t.publishedAt));
  const updates = trades.filter((t) => t.update && sameDay(t.update.at));
  const talk = offset === 0 ? discussions.slice(0, 2) : [];

  return (
    <div className="c-bg min-h-dvh">
      <header className="c-line border-b">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-5 py-4 text-sm">
          <p className="font-serif4 text-lg font-semibold">DrieNova</p>
          <nav aria-label="Concept D navigation" className="c-muted flex gap-5"><a href="#" aria-current="page" className="font-semibold" style={{ color: 'var(--c-ink)' }} onClick={(e) => e.preventDefault()}>Brief</a><a href="#" onClick={(e) => e.preventDefault()}>Academy</a><a href="#" onClick={(e) => e.preventDefault()}>Community</a></nav>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-5 py-10">
        <div className="flex items-center justify-between gap-4">
          <button type="button" onClick={() => setOffset((o) => Math.min(29, o + 1))} disabled={offset >= 29} aria-label="Previous day" className="c-line inline-flex size-11 cursor-pointer items-center justify-center border c-radius disabled:opacity-40"><ChevronLeft aria-hidden className="size-4" /></button>
          <p className="c-muted text-sm" aria-live="polite">{offset === 0 ? 'Today' : `${offset} day${offset > 1 ? 's' : ''} ago`}</p>
          <button type="button" onClick={() => setOffset((o) => Math.max(0, o - 1))} disabled={offset === 0} aria-label="Next day" className="c-line inline-flex size-11 cursor-pointer items-center justify-center border c-radius disabled:opacity-40"><ChevronRight aria-hidden className="size-4" /></button>
        </div>
        <h1 className="font-serif4 mt-6 text-4xl font-semibold leading-tight sm:text-5xl">{dateLabel}</h1>
        <p className="c-muted mt-3 text-lg">
          {offset === 0 ? `${greeting()}, ${member.name}. ` : ''}
          {calls.length} new call{calls.length === 1 ? '' : 's'}, {updates.length} update{updates.length === 1 ? '' : 's'}.
        </p>

        <section aria-labelledby="brief-calls" className="mt-10">
          <h2 id="brief-calls" className="font-serif4 c-line border-b pb-2 text-xl font-semibold">New calls</h2>
          {calls.length === 0 ? <p className="c-muted py-4">Nothing was published this day.</p> : calls.map((t) => (
            <article key={t.id} className="c-line border-b py-5">
              <p className="flex flex-wrap items-baseline gap-x-3"><span className="text-lg font-semibold">{t.instrument}</span><Side t={t} /><span className="c-muted text-sm">{t.timeframe} · {daysLeft(t.expiresAt)} days left in feed</span></p>
              <p className="mt-2 text-[17px] leading-relaxed">{t.rationale}</p>
              <p className="mt-3 text-sm tabular-nums">Entry <strong>{t.entry}</strong> · Target <strong className="c-long">{t.targets.join(', ')}</strong> · Stop <strong className="c-short">{t.stop}</strong></p>
            </article>
          ))}
        </section>

        <section aria-labelledby="brief-updates" className="mt-10">
          <h2 id="brief-updates" className="font-serif4 c-line border-b pb-2 text-xl font-semibold">On earlier calls</h2>
          {updates.length === 0 ? <p className="c-muted py-4">No updates this day.</p> : updates.map((t) => (
            <p key={t.id} className="c-line border-b py-4 text-[17px]"><span className="font-semibold">{t.instrument} — {t.update!.label}.</span> {t.update!.text}</p>
          ))}
        </section>

        {offset === 0 && (
          <section aria-labelledby="brief-lesson" className="c-soft mt-10 p-6 c-radius">
            <h2 id="brief-lesson" className="font-serif4 text-xl font-semibold">Your seven minutes</h2>
            <p className="mt-2 text-[17px]">“{course.next.title}”, lesson {course.completed + 1} of {course.total} in {course.title}.</p>
            <button type="button" className="c-btn mt-4 min-h-11 cursor-pointer px-5 text-sm font-medium">Watch the lesson</button>
          </section>
        )}

        {talk.length > 0 && (
          <section aria-labelledby="brief-talk" className="mt-10">
            <h2 id="brief-talk" className="font-serif4 c-line border-b pb-2 text-xl font-semibold">From the community</h2>
            {talk.map((d) => (
              <blockquote key={d.id} className="c-line border-b py-4">
                <p className="font-serif4 text-lg leading-relaxed">“{d.body}”</p>
                <footer className="c-muted mt-1 text-sm">{d.author} in {d.space} · {d.replies} replies</footer>
              </blockquote>
            ))}
          </section>
        )}
        <p className="c-muted mt-12 text-xs">Education only, not financial advice. Sample data.</p>
      </main>
    </div>
  );
}

// ============================================================ E · Community Floor
// Spaces on the left, one mixed feed in the middle, personal context on the right.
const spaces = [['Home', 0], ['Academy', 0], ['Daily calls', 2], ['Setups', 4], ['Journal', 1], ['Questions', 0]] as const;
type FeedItem = { kind: 'call'; t: SampleTrade; at: string } | { kind: 'post'; d: (typeof discussions)[number]; at: string };

export function CommunityFloor() {
  const [filter, setFilter] = useState<'All' | 'Calls' | 'Discussions'>('All');
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [draft, setDraft] = useState('');
  const feed: FeedItem[] = ([
    ...trades.filter((t) => daysLeft(t.expiresAt) > 0).map((t) => ({ kind: 'call' as const, t, at: t.publishedAt })),
    ...discussions.map((d) => ({ kind: 'post' as const, d, at: d.at })),
  ] as FeedItem[]).sort((a, b) => b.at.localeCompare(a.at)).filter((i) => filter === 'All' || (filter === 'Calls' ? i.kind === 'call' : i.kind === 'post'));
  const leaving = trades.filter((t) => daysLeft(t.expiresAt) > 0).sort((a, b) => a.expiresAt.localeCompare(b.expiresAt)).slice(0, 2);

  return (
    <div className="c-bg min-h-dvh">
      <header className="c-surface c-line border-b">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-3">
          <p className="text-lg font-semibold">DrieNova</p>
          <span className="c-soft c-accent inline-flex size-9 items-center justify-center rounded-full text-sm font-semibold" aria-label={`Signed in as ${member.name}`}>{member.name[0]}</span>
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-6 px-5 py-6 lg:grid-cols-[200px_minmax(0,1fr)_280px]">
        <nav aria-label="Spaces" className="flex gap-2 overflow-x-auto lg:flex-col lg:gap-0.5">
          {spaces.map(([name, unread], i) => (
            <a key={name} href="#" onClick={(e) => e.preventDefault()} aria-current={i === 0 ? 'page' : undefined}
              className={`flex min-h-10 shrink-0 items-center justify-between gap-3 rounded-lg px-3 text-sm ${i === 0 ? 'c-soft font-semibold' : 'c-muted'}`}>
              {name}{unread > 0 && <span className="c-accent text-xs font-semibold" aria-label={`${unread} new`}>{unread}</span>}
            </a>
          ))}
        </nav>

        <main className="min-w-0 space-y-4">
          <form onSubmit={(e) => { e.preventDefault(); setDraft(''); }} className="c-surface c-line border p-4 c-radius">
            <label htmlFor="floor-compose" className="sr-only">Start a discussion</label>
            <textarea id="floor-compose" value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} placeholder="Share a setup or ask a question…" className="w-full resize-none bg-transparent text-base outline-none" />
            <div className="flex justify-end"><button type="submit" disabled={!draft.trim()} className="c-btn min-h-10 cursor-pointer px-4 text-sm font-medium disabled:opacity-50">Post</button></div>
          </form>
          <div role="tablist" aria-label="Filter feed" className="c-line flex gap-4 border-b text-sm">
            {(['All', 'Calls', 'Discussions'] as const).map((f) => (
              <button key={f} role="tab" aria-selected={filter === f} type="button" onClick={() => setFilter(f)} className={`min-h-10 cursor-pointer ${filter === f ? 'font-semibold' : 'c-muted'}`} style={filter === f ? { boxShadow: 'inset 0 -2px 0 var(--c-accent)' } : undefined}>{f}</button>
            ))}
          </div>
          {feed.map((item) => item.kind === 'call' ? (
            <article key={item.t.id} className="c-surface c-line border p-5 c-radius">
              <p className="c-muted text-sm"><span className="c-accent font-semibold">Daily call</span> · {ago(item.at)}</p>
              <p className="mt-2 flex flex-wrap items-baseline gap-x-3"><span className="text-lg font-semibold">{item.t.instrument}</span><Side t={item.t} /><span className="c-muted text-sm">{item.t.timeframe}</span></p>
              <p className="mt-2 leading-relaxed">{item.t.rationale}</p>
              <p className="mt-3 text-sm tabular-nums">Entry {item.t.entry} · <span className="c-long">Target {item.t.targets[0]}</span> · <span className="c-short">Stop {item.t.stop}</span></p>
            </article>
          ) : (
            <article key={item.d.id} className="c-surface c-line border p-5 c-radius">
              <p className="text-sm"><span className="font-semibold">{item.d.author}</span> <span className="c-muted">in {item.d.space} · {ago(item.at)}</span></p>
              <p className="mt-2 leading-relaxed">{item.d.body}</p>
              <div className="c-muted mt-3 flex gap-4 text-sm">
                <button type="button" aria-pressed={!!liked[item.d.id]} onClick={() => setLiked((l) => ({ ...l, [item.d.id]: !l[item.d.id] }))} className="inline-flex min-h-9 cursor-pointer items-center gap-1.5">
                  <Heart aria-hidden className="size-4" fill={liked[item.d.id] ? 'currentColor' : 'none'} /> {liked[item.d.id] ? 'Liked' : 'Like'}
                </button>
                <span className="inline-flex items-center gap-1.5"><MessageCircle aria-hidden className="size-4" />{item.d.replies} replies</span>
              </div>
            </article>
          ))}
        </main>

        <aside className="space-y-4">
          <section aria-labelledby="floor-course" className="c-surface c-line border p-5 c-radius">
            <h2 id="floor-course" className="text-sm font-semibold">{course.title}</h2>
            <div className="c-soft mt-3 h-1.5 rounded-full" role="progressbar" aria-label="Course progress" aria-valuenow={Math.round((course.completed / course.total) * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full" style={{ width: `${(course.completed / course.total) * 100}%`, background: 'var(--c-accent)' }} />
            </div>
            <p className="c-muted mt-2 text-sm">{course.completed} of {course.total} · next: {course.next.title}</p>
          </section>
          <section aria-labelledby="floor-leaving" className="c-surface c-line border p-5 c-radius">
            <h2 id="floor-leaving" className="text-sm font-semibold">Leaving the feed soon</h2>
            <ul className="mt-2 space-y-2 text-sm">{leaving.map((t) => <li key={t.id} className="flex justify-between"><span>{t.instrument}</span><span className="c-muted">{daysLeft(t.expiresAt)} days</span></li>)}</ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
