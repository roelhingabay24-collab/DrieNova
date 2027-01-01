import { Check, CircleHelp, Lock, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { RiskNote } from '@/components/brand';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { timeLeft, useAnswer, useQaToday, type Question } from './queries';

const isRight = (q: Question) => q.choice !== null && q.choice === q.correct;

/** Re-renders each half minute, so the time left stays true. */
function useClock() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(t); }, []);
  return now;
}

function Numbers({ questions, current, onPick }: { questions: Question[]; current: number; onPick: (i: number) => void }) {
  return (
    <ol aria-label="Questions" className="flex flex-wrap gap-2">
      {questions.map((q, i) => {
        const state = q.choice === null ? '' : isRight(q) ? ', right' : ', wrong';
        return (
          <li key={q.id}>
            <button type="button" aria-label={`Question ${i + 1}${state}`} aria-current={i === current ? 'step' : undefined} onClick={() => onPick(i)}
              className={cn('relative grid size-11 cursor-pointer place-items-center rounded-lg border text-sm font-semibold tabular-nums',
                q.choice === null ? 'border-line bg-surface-2 text-muted hover:text-ink' : isRight(q) ? 'border-long/50 bg-long-soft text-long' : 'border-short/50 bg-short-soft text-short',
                i === current && 'outline-2 outline-offset-2 outline-accent')}>
              {i + 1}
              {q.choice !== null && (isRight(q) ? <Check aria-hidden className="absolute top-0.5 right-0.5 size-3" /> : <X aria-hidden className="absolute top-0.5 right-0.5 size-3" />)}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function QuestionView({ q, number, count, now, onNext, nextLabel }: { q: Question; number: number; count: number; now: number; onNext: () => void; nextLabel: string }) {
  const [choice, setChoice] = useState<number | null>(null);
  const answer = useAnswer();
  const answered = q.choice !== null;
  const closed = new Date(q.closes_at).getTime() <= now;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (number > 1) heading.current?.focus({ preventScroll: true }); }, [number]);
  return (
    <section aria-labelledby="question" className="mt-6">
      <p className="flex items-center justify-between gap-4 text-[15px]"><span className="font-medium text-accent-text">Question {number} of {count}</span><span className="text-warn tabular-nums">{timeLeft(q.closes_at, now)}</span></p>
      <h2 id="question" ref={heading} tabIndex={-1} className="font-display mt-2 text-2xl leading-tight font-semibold text-balance wrap-anywhere outline-none sm:text-3xl">{q.question}</h2>
      <form className="mt-5" onSubmit={(e) => { e.preventDefault(); if (choice && !answer.isPending) answer.mutate({ id: q.id, choice }); }}>
        <fieldset disabled={answered || closed || answer.isPending}>
          <legend className="sr-only">Choose one answer</legend>
          <div className="space-y-2.5">
            {q.options.map((text, i) => {
              const n = i + 1;
              const right = answered && n === q.correct;
              const wrong = answered && n === q.choice && !right;
              return (
                <label key={n} className={cn('flex min-h-13 items-center gap-3 rounded-lg border px-4 py-3 text-[15px]',
                  right ? 'border-long bg-long-soft' : wrong ? 'border-short bg-short-soft' : 'border-line bg-surface-2/60', !answered && !closed && 'cursor-pointer has-checked:border-accent has-checked:bg-accent-soft hover:border-muted/50')}>
                  {!answered && <input type="radio" name="answer" value={n} checked={choice === n} onChange={() => setChoice(n)} className="size-4.5 shrink-0 accent-(--accent)" />}
                  <span className="min-w-0 flex-1 wrap-anywhere">{text}</span>
                  {right && <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-long"><Check aria-hidden className="size-4" />{q.choice === n ? 'Your answer is right' : 'Right answer'}</span>}
                  {wrong && <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-short"><X aria-hidden className="size-4" />Your answer</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
        {answer.isError && <Notice kind="error" className="mt-4">{answer.error.message}</Notice>}
        {!answered && (
          <>
            <Button type="submit" size="lg" className="mt-5 min-h-12 w-full text-base sm:w-auto sm:px-8" disabled={!choice || closed} loading={answer.isPending}>Send answer</Button>
            <p className="mt-3 text-sm text-muted">You see the right answer after you send yours.</p>
          </>
        )}
      </form>
      <div aria-live="polite">
        {answered && (
          <>
            <p className="sr-only">{isRight(q) ? 'Right.' : `Wrong. The right answer is ${q.options[q.correct! - 1]}.`}</p>
            {q.why && <div className="mt-6 border-t border-line pt-5"><h3 className="font-semibold">Why</h3><p className="mt-2 max-w-prose leading-relaxed whitespace-pre-line text-muted wrap-anywhere">{q.why}</p></div>}
          </>
        )}
      </div>
      {answered && <Button size="lg" className="mt-6 min-h-12 w-full text-base sm:w-auto sm:px-8" onClick={onNext}>{nextLabel}</Button>}
    </section>
  );
}

function Quiz({ questions }: { questions: Question[] }) {
  const now = useClock();
  const firstOpen = questions.findIndex((q) => q.choice === null);
  // By id, not by place: a question that closes meanwhile must not move the member to another one.
  const [picked, setPicked] = useState<string | 'result'>(() => (firstOpen < 0 ? 'result' : questions[firstOpen]!.id));
  const allDone = firstOpen < 0;
  const at = questions.findIndex((q) => q.id === picked);
  if (allDone && (picked === 'result' || at < 0)) {
    const right = questions.filter(isRight).length;
    return (
      <>
        <h2 className="font-display text-3xl font-semibold sm:text-4xl">You got {right} of {questions.length} right.</h2>
        <ol aria-label="Your answers" className="mt-5 border-t border-line">
          {questions.map((q, i) => (
            <li key={q.id} className="border-b border-line">
              <button type="button" onClick={() => setPicked(q.id)} className="flex min-h-14 w-full cursor-pointer items-center gap-4 rounded-md px-1 py-3 text-left hover:bg-surface-2/60">
                <span className="w-5 shrink-0 text-muted tabular-nums">{i + 1}</span>
                <span className="min-w-0 flex-1 wrap-anywhere">{q.question}</span>
                <span className={cn('shrink-0 text-sm font-medium', isRight(q) ? 'text-long' : 'text-short')}>{isRight(q) ? 'Right' : 'Wrong'}</span>
              </button>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-muted">Tap a question to see its answer again.</p>
      </>
    );
  }
  const index = at < 0 ? Math.max(0, firstOpen) : at;
  const q = questions[index]!;
  const next = questions.slice(index + 1).find((x) => x.choice === null) ?? questions.find((x) => x.choice === null && x.id !== q.id);
  return (
    <>
      <Numbers questions={questions} current={index} onPick={(i) => setPicked(questions[i]!.id)} />
      <QuestionView key={q.id} q={q} number={index + 1} count={questions.length} now={now} nextLabel={next ? 'Next question' : 'See your result'} onNext={() => setPicked(next?.id ?? 'result')} />
    </>
  );
}

export function QaPage() {
  const today = useQaToday();
  return (
    <>
      <PageHeader title="Questions and answers" />
      <div className="max-w-2xl">
        {today.isPending ? <LoadingBlock label="Loading questions" /> : today.isError ? <ErrorNotice error={today.error} onRetry={() => void today.refetch()} />
          : today.data.locked ? (
            <EmptyState icon={<Lock />} title="Questions are for members" action={<ButtonLink to="/membership" size="lg">See membership</ButtonLink>}>
              With an active membership you answer trading questions and see why each answer is right.
            </EmptyState>
          ) : today.data.questions.length === 0 ? <EmptyState icon={<CircleHelp />} title="No questions right now">New ones show up here when they are posted.</EmptyState>
            : <Quiz questions={today.data.questions} />}
        <RiskNote className="mt-10" />
      </div>
    </>
  );
}
