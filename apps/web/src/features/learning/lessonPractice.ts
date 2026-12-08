import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { db } from '@/lib/supabase';

export const answers = ['option_a', 'option_b', 'option_c'] as const;
export type Answer = typeof answers[number];
export type Practice = Record<Answer, string> & {
  correct_option: Answer; question: string; explanation: string;
};

export function useLessonPractice(lessonId: string | undefined, enabled: boolean) {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['lesson-practice', userId, lessonId],
    enabled: enabled && Boolean(lessonId),
    queryFn: async () => {
      const { data, error } = await db().from('lesson_practice')
        .select('question,option_a,option_b,option_c,correct_option,explanation').eq('lesson_id', lessonId!).maybeSingle();
      if (error) throw error;
      return data as Practice | null;
    },
  });
}
