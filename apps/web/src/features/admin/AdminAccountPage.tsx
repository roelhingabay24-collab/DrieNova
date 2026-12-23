import { validateDisplayName } from '@drienova/shared';
import { useMutation } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/field';
import { Badge, Card, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db, friendlyError } from '@/lib/supabase';

/** Staff-only account settings kept inside the Admin portal so staff never enter the member shell. */
export function AdminAccountPage() {
  const { userId, email, displayName, roles, aal, refresh } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(displayName ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const roleLabel = roles.includes('owner') ? 'Owner' : 'Admin';

  const rename = useMutation({
    mutationFn: async () => {
      const { error } = await db().from('profiles').update({ display_name: name.trim() }).eq('id', userId!);
      if (error) throw new Error(friendlyError(error));
      await refresh();
      toast.success('Display name saved');
    },
  });

  return (
    <>
      <PageHeader eyebrow="System" title="Account settings" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Profile</h2>
            <Badge tone="accent">{roleLabel}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted wrap-anywhere">Signed in as {email}</p>
          <form
            className="mt-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const v = validateDisplayName(name);
              setNameError(v);
              if (!v) rename.mutate();
            }}
          >
            <TextField label="Display name" value={name} onChange={(e) => setName(e.target.value)} error={nameError} maxLength={40} />
            {rename.isSuccess && <Notice kind="success">Display name saved.</Notice>}
            {rename.isError && <Notice kind="error">{(rename.error as Error).message}</Notice>}
            <Button type="submit" variant="secondary" loading={rename.isPending}>Save name</Button>
          </form>
        </Card>

        <Card className="flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Security</h2>
              <Badge tone={aal === 'aal2' ? 'long' : 'neutral'}>{aal === 'aal2' ? '2FA verified' : 'Standard session'}</Badge>
            </div>
            <p className="mt-2 flex items-start gap-2 text-sm text-muted">
              <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-text" />
              Staff accounts are isolated to the Admin portal. Sign out if you need to test with a separate learner account.
            </p>
          </div>
          <div className="mt-4 border-t border-line pt-3">
            <Link to="/forgot-password" className="inline-flex min-h-9 items-center text-sm font-medium text-accent-text underline-offset-4 hover:underline pointer-coarse:min-h-11">Change password</Link>
          </div>
        </Card>
      </div>
    </>
  );
}
