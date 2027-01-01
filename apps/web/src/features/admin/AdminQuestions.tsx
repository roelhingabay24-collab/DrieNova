import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useConfirm, useToast } from '@/components/ui/feedback';
import { TextArea, TextField } from '@/components/ui/field';
import { EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { qaError, timeLeft } from '@/features/qa/queries';
import { cn } from '@/lib/cn';
import { db } from '@/lib/supabase';
import { ADMIN_PAGE_SIZE, ADMIN_PAGE_SIZES, ListPages, Section, Table } from './shared';

const DAY_MS = 86_400_000;
const MAX_OPTIONS = 6;
interface Row { id: string; question: string; options: string[]; correct: number; why: string; posted_at: string; answers: number; right_answers: number; total: number }
interface Form { id: string | null; question: string; options: string[]; /** Counted from 1; 0 means none marked yet. */ correct: number; why: string }
const blank: Form = { id: null, question: '', options: ['', '', ''], correct: 0, why: '' };

function useQuestions(open: boolean, page: number, size: number) {
  return useQuery({
    queryKey: ['admin-questions', open, page, size],
    refetchInterval: open ? 60_000 : false,
    queryFn: async () => {
      const { data, error } = await db().rpc('admin_questions', { p_open: open, p_limit: size, p_offset: page * size });
      if (error) throw error;
      return data as Row[];
    },
  });
}

const rightShare = (q: Row) => (Number(q.answers) ? `${Math.round((Number(q.right_answers) / Number(q.answers)) * 100)}%` : '–');

export function AdminQuestionsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [openPage, setOpenPage] = useState(0);
  const [oldPage, setOldPage] = useState(0);
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  const open = useQuestions(true, openPage, size);
  const old = useQuestions(false, oldPage, size);
  const [f, setF] = useState<Form>(blank);
  const [error, setError] = useState<string | null>(null);
  const questionField = useRef<HTMLDivElement>(null);
  const focusQuestion = () => window.setTimeout(() => questionField.current?.querySelector('input')?.focus());
  const openTotal = Number(open.data?.[0]?.total ?? 0);
  const next = openTotal + 1;
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin-questions'] });

  const save = useMutation({
    onMutate: () => setError(null),
    mutationFn: async (_: { another: boolean }) => {
      const filled = f.options.map((text, i) => ({ text: text.trim(), right: i + 1 === f.correct })).filter((o) => o.text);
      const correct = filled.findIndex((o) => o.right) + 1;
      if (filled.length < 2) throw new Error('Write at least two answers.');
      if (!correct) throw new Error('Mark the right answer.');
      const { error } = await db().rpc('admin_save_question', { p_id: f.id, p_question: f.question, p_options: filled.map((o) => o.text), p_correct: correct, p_why: f.why });
      if (error) throw qaError(error);
    },
    onSuccess: (_, { another }) => {
      toast.success(f.id ? 'Question saved' : `Question ${next} posted`);
      setError(null);
      setF(blank);
      refresh();
      if (another) focusQuestion();
    },
    onError: (e) => setError(e.message),
  });
  const act = useMutation({
    mutationFn: async ({ name, id }: { name: 'admin_repost_question' | 'admin_delete_question'; id: string }) => {
      if (name === 'admin_delete_question' && !await confirm({ title: 'Delete this question?', description: 'The question and the answers people gave are deleted. This cannot be undone.', confirmLabel: 'Delete', cancelLabel: 'Keep it', tone: 'danger' })) return null;
      const { error } = await db().rpc(name, { p_id: id });
      if (error) throw qaError(error);
      return name;
    },
    onSuccess: (name, { id }) => {
      if (!name) return;
      setError(null);
      if (f.id === id) setF(blank);
      toast.success(name === 'admin_repost_question' ? 'Posted again for 24 hours' : 'Question deleted');
      refresh();
    },
    onError: (e) => setError(e.message),
  });
  const edit = (q: Row) => { setError(null); setF({ id: q.id, question: q.question, options: [...q.options], correct: q.correct, why: q.why }); focusQuestion(); };
  const setOption = (i: number, text: string) => setF({ ...f, options: f.options.map((o, n) => (n === i ? text : o)) });
  const dropOption = (i: number) => setF({ ...f, options: f.options.filter((_, n) => n !== i), correct: f.correct === i + 1 ? 0 : f.correct > i + 1 ? f.correct - 1 : f.correct });
  const actions = (q: Row, closed: boolean) => (
    <span className="inline-flex justify-end gap-1 max-sm:flex-col">
      {closed && <Button size="sm" variant="ghost" className="text-accent-text" aria-label={`Post again: ${q.question}`} disabled={act.isPending} onClick={() => act.mutate({ name: 'admin_repost_question', id: q.id })}>Post again</Button>}
      <Button size="sm" variant="ghost" aria-label={`Edit: ${q.question}`} onClick={() => edit(q)}>Edit</Button>
      <Button size="sm" variant="ghost" className="text-short" aria-label={`Delete: ${q.question}`} disabled={act.isPending} onClick={() => act.mutate({ name: 'admin_delete_question', id: q.id })}>Delete</Button>
    </span>
  );

  return (
    <>
      <PageHeader eyebrow="Content" title="Q&A">Only people with an active membership can answer. Each question closes 24 hours after you post it.</PageHeader>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Section title={f.id ? 'Edit question' : `Question ${next}`}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!save.isPending) save.mutate({ another: (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'another' }); }}>
            <div ref={questionField}><TextField label="Question" value={f.question} required minLength={3} maxLength={300} onChange={(e) => setF({ ...f, question: e.target.value })} /></div>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Answers. Mark the right one.</legend>
              <div className="space-y-2">
                {f.options.map((text, i) => {
                  const right = f.correct === i + 1;
                  return (
                    <div key={i} className={cn('flex min-h-11 items-center gap-3 rounded-lg border pr-1 pl-3', right ? 'border-long bg-long-soft' : 'border-line')}>
                      <input type="radio" name="right-answer" aria-label={`Answer ${i + 1} is right`} checked={right} onChange={() => { setError(null); setF({ ...f, correct: i + 1 }); }} className="size-4.5 shrink-0 cursor-pointer accent-(--long)" />
                      <input value={text} aria-label={`Answer ${i + 1}`} maxLength={200} placeholder={`Answer ${i + 1}`} onChange={(e) => setOption(i, e.target.value)} className="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted sm:text-sm" />
                      {right && <span className="text-sm font-medium text-long">Right</span>}
                      {f.options.length > 2 && <button type="button" aria-label={`Remove answer ${i + 1}`} onClick={() => dropOption(i)} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-md text-muted hover:text-ink"><X aria-hidden className="size-4" /></button>}
                    </div>
                  );
                })}
              </div>
              {f.options.length < MAX_OPTIONS && <Button type="button" size="sm" variant="ghost" className="mt-2 text-accent-text" onClick={() => setF({ ...f, options: [...f.options, ''] })}>Add another answer</Button>}
            </fieldset>
            <TextArea label="Why it is right (shown after answering)" value={f.why} maxLength={600} rows={3} onChange={(e) => setF({ ...f, why: e.target.value })} />
            {error && <Notice kind="error">{error}</Notice>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" value="post" loading={save.isPending}>{f.id ? 'Save question' : `Post question ${next}`}</Button>
              {f.id ? <Button type="button" variant="ghost" onClick={() => { setF(blank); setError(null); }}>Cancel</Button>
                : <Button type="submit" value="another" variant="secondary" disabled={save.isPending}>Post and add another</Button>}
            </div>
            <p className="text-sm text-muted">Members stop seeing it 24 hours after you post it.</p>
          </form>
        </Section>
        <div className="min-w-0 space-y-6">
          <Section title={`Open now, ${openTotal} ${openTotal === 1 ? 'question' : 'questions'}`}>
            {open.isPending ? <LoadingBlock /> : open.isError ? <ErrorNotice error={open.error} onRetry={() => void open.refetch()} /> : open.data.length === 0 ? <EmptyState title={openPage ? 'No questions on this page' : 'No open questions'}>{!openPage && 'Members see a question as soon as you post it.'}</EmptyState> : (
              <Table caption="Open questions" head={['Question', 'Time left', 'Answers', 'Right', '']}>
                {open.data.map((q, i) => (
                  <tr key={q.id}>
                    <td className="px-3 py-2.5 font-medium wrap-anywhere"><span className="flex gap-3"><span className="min-w-4 text-muted tabular-nums">{openPage * size + i + 1}</span>{q.question}</span></td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-long tabular-nums">{timeLeft(new Date(new Date(q.posted_at).getTime() + DAY_MS).toISOString())}</td>
                    <td className="px-3 py-2.5 tabular-nums">{q.answers}</td>
                    <td className="px-3 py-2.5 tabular-nums">{rightShare(q)}</td>
                    <td className="px-3 py-2.5 text-right">{actions(q, false)}</td>
                  </tr>
                ))}
              </Table>
            )}
            {open.data && <ListPages label="Open question pages" page={openPage} hasNext={(openPage + 1) * size < openTotal} total={openTotal} size={size} noun="questions" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={setOpenPage} />}
          </Section>
          <Section title="Removed after 24 hours">
            {old.isPending ? <LoadingBlock /> : old.isError ? <ErrorNotice error={old.error} onRetry={() => void old.refetch()} /> : old.data.length === 0 ? <p className="text-sm text-muted">Questions move here when their 24 hours are over. You can post them again.</p> : (
              <Table caption="Removed questions" head={['Question', 'Answers', 'Right', '']}>
                {old.data.map((q) => (
                  <tr key={q.id}>
                    <td className="px-3 py-2.5 font-medium wrap-anywhere">{q.question}</td>
                    <td className="px-3 py-2.5 tabular-nums">{q.answers}</td>
                    <td className="px-3 py-2.5 tabular-nums">{rightShare(q)}</td>
                    <td className="px-3 py-2.5 text-right">{actions(q, true)}</td>
                  </tr>
                ))}
              </Table>
            )}
            {old.data && <ListPages label="Removed question pages" page={oldPage} hasNext={(oldPage + 1) * size < Number(old.data[0]?.total ?? 0)} total={Number(old.data[0]?.total ?? 0)} size={size} noun="questions" onPage={setOldPage} />}
          </Section>
        </div>
      </div>
    </>
  );
}
