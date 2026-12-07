import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { LoadingBlock, Notice } from '@/components/ui/misc';
import { isStaff, useAuth } from '@/lib/auth';
import { isConfigured } from '@/lib/supabase';

function FullPageLoading() {
  return <div className="mx-auto max-w-3xl p-8"><LoadingBlock label="Checking your session" /></div>;
}

export function ConfigNotice() {
  if (isConfigured) return null;
  return (
    <div className="mx-auto max-w-3xl p-4">
      <Notice kind="warn" title="Backend not connected">
        This build has no Supabase project. Set{' '}
        <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see <code>.env.example</code>).
      </Notice>
    </div>
  );
}

/** UX guard only. Data access is enforced by Postgres RLS whatever the UI shows. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { loading, userId } = useAuth();
  const location = useLocation();
  if (!isConfigured) return <ConfigNotice />;
  if (loading) return <FullPageLoading />;
  if (!userId) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`} replace />;
  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { loading, userId, roles, aal, adminMfaRequired } = useAuth();
  const location = useLocation();
  if (!isConfigured) return <ConfigNotice />;
  if (loading) return <FullPageLoading />;
  const next = encodeURIComponent(location.pathname + location.search + location.hash);
  if (!userId) return <Navigate to={`/login?next=${next}`} replace />;
  if (!isStaff(roles)) return <Navigate to="/dashboard" replace />;
  // While the database switch requires MFA, admin capability needs an aal2 session; send admins to verify first.
  if (adminMfaRequired && aal !== 'aal2') return <Navigate to={`/mfa?next=${next}`} replace />;
  return <>{children}</>;
}
