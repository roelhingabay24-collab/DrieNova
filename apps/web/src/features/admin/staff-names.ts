import { useQuery } from '@tanstack/react-query';
import { db } from '@/lib/supabase';

/** Display names for the given account ids. Lists still work without them, so a failed read is not an error. */
export async function fetchNames(ids: (string | null | undefined)[]): Promise<Record<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))].sort();
  if (!unique.length) return {};
  const { data } = await db().from('profiles').select('id,display_name').in('id', unique);
  return Object.fromEntries((data ?? []).map((row) => [row.id as string, row.display_name as string]));
}

export function useNames(ids: (string | null | undefined)[]) {
  const key = [...new Set(ids.filter(Boolean))].sort().join();
  return useQuery({ queryKey: ['admin-names', key], enabled: Boolean(key), queryFn: () => fetchNames(ids), staleTime: 300_000 }).data ?? {};
}
