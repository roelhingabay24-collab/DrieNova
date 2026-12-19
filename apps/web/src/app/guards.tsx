import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { LoadingBlock, Notice } from '@/components/ui/misc';
import { homeForRole, isStaff, useAuth } from '@/lib/auth';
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

/** Guest-only routes (landing, onboarding, invitation request): signed-in users go straight to their workspace. */
export function RequireGuest({ children }: { children: ReactNode }) {
  const { loading, userId, roles } = useAuth();
  if (isConfigured && loading) return <FullPageLoading />;
  if (userId) return <Navigate to={homeForRole(roles)} replace />;
  return <>{children}</>;
}

/** UX guard for signed-in utility routes shared by any role (e.g. MFA, password reset). */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { loading, userId } = useAuth();
  const location = useLocation();
  if (!isConfigured) return <ConfigNotice />;
  if (loading) return <FullPageLoading />;
  if (!userId) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`} replace />;
  return <>{children}</>;
}

/** Learner workspace guard: requires a signed-in member and keeps staff strictly inside the Admin portal. */
export function RequireMember({ children }: { children: ReactNode }) {
  const { loading, userId, roles, invited } = useAuth();
  const location = useLocation();
  if (!isConfigured) return <ConfigNotice />;
  if (loading) return <FullPageLoading />;
  if (!userId) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`} replace />;
  if (isStaff(roles)) return <Navigate to="/admin" replace />;
  // An account that has not entered its invitation code yet finishes sign-up first.
  if (!invited) return <Navigate to={`/invitation?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`} replace />;
  return <>{children}</>;
}

/** Admin portal guard: requires a staff role and an aal2 MFA session when required by the database. */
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
