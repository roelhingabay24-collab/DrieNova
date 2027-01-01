import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox, TextField } from '@/components/ui/field';
import { EmptyState, ErrorNotice, LoadingBlock, Notice } from '@/components/ui/misc';
import { db } from '@/lib/supabase';
import { readPage } from '@/components/ui/pages';
import { ADMIN_PAGE_SIZE, ADMIN_PAGE_SIZES, EditorDialog, ListPages } from './shared';

type CourseOption = { id: string; title: string; status: string };

export function PlanCoursesDialog({ plan, onDismiss, onSaved }: {
  plan: { id: string; name: string }; onDismiss: () => void; onSaved: () => void;
}) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  const [selection, setSelection] = useState<CourseOption[] | null>(null);
  const included = useQuery({
    queryKey: ['admin-plan-courses', plan.id],
    staleTime: Infinity,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await db().from('plan_courses').select('courses(id,title,status)').eq('plan_id', plan.id);
      if (error) throw error;
      return (data as unknown as { courses: CourseOption | null }[]).flatMap((row) => row.courses ? [row.courses] : []);
    },
  });
  const options = useQuery({
    queryKey: ['admin-plan-course-options', search, page, size],
    queryFn: async () => {
      let query = db().from('courses').select('id,title,status', { count: 'exact' }).order('title').order('id')
        .range(page * size, (page + 1) * size);
      if (search) query = query.ilike('title', `%${search.replace(/[\\%_]/g, '\\$&')}%`);
      return readPage<CourseOption>(await query);
    },
  });
  const selected = selection ?? included.data ?? [];
  const dirty = !!included.data && (selected.length !== included.data.length || selected.some((row) => !included.data.some((original) => original.id === row.id)));
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await db().rpc('admin_set_plan_courses', {
        p_plan_id: plan.id,
        p_course_ids: selected.map((row) => row.id),
        p_expected: included.data!.map((row) => row.id),
      });
      if (error) throw new Error(error.message.includes('plan_courses_changed')
        ? 'Another admin changed this selection. Reopen the dialog to see the current courses.'
        : 'Could not save the course selection. Try again.');
    },
    onSuccess: () => {
      for (const key of ['plans', 'memberships', 'library', 'course-access']) void qc.invalidateQueries({ queryKey: [key] });
      onSaved();
    },
  });
  return (
    <EditorDialog title={`Courses in ${plan.name}`} onDismiss={onDismiss} dirty={dirty} busy={save.isPending}>
      <p className="mb-4 text-sm text-muted">This selection applies to current and future memberships on this plan. Access from a separate course purchase is managed independently.</p>
      {included.isPending ? <LoadingBlock /> : included.isError ? <ErrorNotice error={included.error} onRetry={() => void included.refetch()} /> : <div className="space-y-4">
        <div className="rounded-lg bg-surface-2 p-3">
          <h3 className="text-sm font-semibold">Included courses ({selected.length})</h3>
          {selected.length === 0 ? <p className="mt-1 text-sm text-muted">No courses selected.</p> : <ul className="mt-1 divide-y divide-line">
            {selected.map((course) => <li key={course.id} className="flex items-center justify-between gap-2 py-1 text-sm">
              <span className="wrap-anywhere">{course.title}</span>
              <Button size="sm" variant="ghost" aria-label={`Remove ${course.title}`} disabled={save.isPending}
                onClick={() => setSelection(selected.filter((row) => row.id !== course.id))}>Remove</Button>
            </li>)}
          </ul>}
        </div>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault();
          setSearch(String(new FormData(event.currentTarget).get('course') ?? '').trim());
          setPage(0);
        }}>
          <TextField label="Find a course" name="course" type="search" maxLength={80} />
          <Button type="submit" variant="secondary">Search</Button>
        </form>
        {options.isPending ? <LoadingBlock /> : options.isError ? <ErrorNotice error={options.error} onRetry={() => void options.refetch()} />
          : !options.data.length ? <EmptyState title="No courses found" /> : <ul className="divide-y divide-line border-y border-line">
            {options.data.slice(0, size).map((course) => {
              const checked = selected.some((row) => row.id === course.id);
              return <li key={course.id} className="py-2"><Checkbox label={course.title} hint={course.status !== 'published' ? course.status : undefined}
                checked={checked} disabled={save.isPending || (!checked && selected.length >= 200)}
                onChange={() => setSelection(checked ? selected.filter((row) => row.id !== course.id) : [...selected, course])} /></li>;
            })}
          </ul>}
        {options.data && <ListPages page={page} hasNext={options.data.length > size} total={options.data.total} size={size} noun="courses" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={setPage} />}
        {save.error && <Notice kind="error">{save.error.message}</Notice>}
        <Button loading={save.isPending} disabled={!dirty} onClick={() => save.mutate()}>Save included courses</Button>
      </div>}
    </EditorDialog>
  );
}
