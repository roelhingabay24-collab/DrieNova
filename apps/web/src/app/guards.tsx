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
        This build has no Supabase project and demo mode is off. To explore with sample data, build with{' '}
        <code>VITE_DEMO_MODE=true</code>, or run <code>npm run dev</code>, which includes demo accounts. To go live, set{' '}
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
  if (!userId) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { loading, userId, roles, aal } = useAuth();
  const location = useLocation();
  if (!isConfigured) return <ConfigNotice />;
  if (loading) return <FullPageLoading />;
  if (!userId) return <Navigate to={`/admin/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (!isStaff(roles)) return <Navigate to="/dashboard" replace />;
  // Admin capability in the database requires an MFA (aal2) session; send admins to verify first.
  if (aal !== 'aal2') return <Navigate to={`/mfa?next=${encodeURIComponent(location.pathname)}`} replace />;
  return <>{children}</>;
}
