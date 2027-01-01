import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { db, friendlyError, isConfigured } from '@/lib/supabase';

/** `correct` and `why` stay null until this member has answered: the database does not send them before. */
export interface Question { id: string; question: string; options: string[]; closes_at: string; choice: number | null; correct: number | null; why: string | null }
export interface QaToday { locked: boolean; questions: Question[] }

const MESSAGES: Record<string, string> = {
  membership_required: 'You need an active membership to answer.',
  question_closed: 'This question has closed. Its 24 hours are over.',
  choice_invalid: 'Choose one of the answers.',
  question_invalid: 'Write a question of 3 to 300 characters. The reason can have up to 600.',
  options_invalid: 'Add 2 to 6 different answers of up to 200 characters, and mark the right one.',
  question_answered: 'Somebody already answered this question, so its answers can no longer change. You can still fix the wording of the question and the reason.',
  question_not_found: 'This question is no longer there. Refresh the page.',
};
export function qaError(error: unknown): Error {
  const text = (error as { message?: string })?.message ?? '';
  const code = Object.keys(MESSAGES).find((c) => text.includes(c));
  return new Error(code ? MESSAGES[code] : friendlyError(error));
}

export function useQaToday() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['qa-today', userId],
    enabled: isConfigured && Boolean(userId),
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await db().rpc('qa_today');
      if (error) throw error;
      return data as QaToday;
    },
  });
}

export function useAnswer() {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const key = ['qa-today', userId];
  return useMutation({
    mutationFn: async ({ id, choice }: { id: string; choice: number }) => {
      const { data, error } = await db().rpc('answer_question', { p_id: id, p_choice: choice });
      if (error) throw qaError(error);
      return data as { choice: number; correct: number; why: string };
    },
    onSuccess: (result, { id }) => qc.setQueryData<QaToday>(key, (old) => old && { ...old, questions: old.questions.map((q) => (q.id === id ? { ...q, ...result } : q)) }),
    onError: () => void qc.invalidateQueries({ queryKey: key }),
  });
}

/** "6 h 20 min left", "4 min left" */
export function timeLeft(closesAt: string, now = Date.now()): string {
  const minutes = Math.ceil((new Date(closesAt).getTime() - now) / 60_000);
  if (minutes <= 0) return 'Closed';
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return `${[h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ')} left`;
}
