import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useConfirm, useToast } from '@/components/ui/feedback';
import { SelectField, TextArea, TextField } from '@/components/ui/field';
import { ErrorNotice, LoadingBlock } from '@/components/ui/misc';
import { answers, useLessonPractice, type Answer, type Practice } from '@/features/learning/lessonPractice';
import { db } from '@/lib/supabase';
import { EditorDialog } from './shared';

const blank: Practice = { question: '', option_a: '', option_b: '', option_c: '', correct_option: 'option_a', explanation: '' };

function PracticeForm({ lessonId, original, onDismiss }: { lessonId: string; original: Practice | null; onDismiss: () => void }) {
  const [draft, setDraft] = useState(original ?? blank);
  const qc = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const save = useMutation({
    mutationFn: async (remove: boolean) => {
      const result = remove
        ? await db().from('lesson_practice').delete().eq('lesson_id', lessonId)
        : await db().from('lesson_practice').upsert({ ...draft, lesson_id: lessonId });
      if (result.error) throw result.error;
      return remove;
    },
    onSuccess: (removed) => {
      toast.success(removed ? 'Knowledge check removed' : 'Knowledge check saved');
      void qc.invalidateQueries({ queryKey: ['lesson-practice'] });
      onDismiss();
    },
  });
  return (
    <EditorDialog title="Lesson knowledge check" onDismiss={onDismiss} busy={save.isPending} dirty={JSON.stringify(draft) !== JSON.stringify(original ?? blank)}>
      <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (!save.isPending) save.mutate(false); }}>
        <TextArea label="Question" rows={2} value={draft.question} maxLength={400} required onChange={(e) => setDraft({ ...draft, question: e.target.value })} />
        {answers.map((key, index) => <TextField key={key} label={`Answer ${index + 1}`} value={draft[key]} maxLength={200} required onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />)}
        <SelectField label="Correct answer" value={draft.correct_option} onChange={(e) => setDraft({ ...draft, correct_option: e.target.value as Answer })}>
          {answers.map((key, index) => <option key={key} value={key}>Answer {index + 1}</option>)}
        </SelectField>
        <TextArea label="Explanation" rows={2} value={draft.explanation} maxLength={600} required onChange={(e) => setDraft({ ...draft, explanation: e.target.value })} />
        {save.error && <ErrorNotice error={save.error} />}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={save.isPending}>Save knowledge check</Button>
          {original && <Button variant="secondary" disabled={save.isPending} onClick={async () => {
            if (await confirm({
              title: 'Remove knowledge check?',
              description: 'Members will no longer see this practice question on this lesson.',
              confirmLabel: 'Remove check',
              tone: 'danger',
            })) save.mutate(true);
          }}>Remove check</Button>}
        </div>
      </form>
    </EditorDialog>
  );
}

export function LessonPracticeEditor({ lessonId, onDismiss }: { lessonId: string; onDismiss: () => void }) {
  const check = useLessonPractice(lessonId, true);
  if (check.isSuccess) return <PracticeForm lessonId={lessonId} original={check.data} onDismiss={onDismiss} />;
  return <EditorDialog title="Lesson knowledge check" onDismiss={onDismiss}>
    {check.isError ? <ErrorNotice error={check.error} onRetry={() => void check.refetch()} /> : <LoadingBlock />}
  </EditorDialog>;
}
