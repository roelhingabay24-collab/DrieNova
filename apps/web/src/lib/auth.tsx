import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from './supabase';

export type Aal = 'aal1' | 'aal2';

interface AuthState {
  loading: boolean;
  session: Session | null;
  userId: string | null;
  email: string | null;
  displayName: string | null;
  roles: Array<'admin' | 'owner'>;
  /**
   * Whether this account has redeemed an invitation. Accounts are created first and enter their code
   * after; until then the database treats them as inactive. Used for routing only.
   */
  invited: boolean;
  /** Current assurance level and whether the user has a verified MFA factor. */
  aal: Aal;
  nextAal: Aal;
  /** Whether the admin portal needs an aal2 session (database switch; true unless the server says otherwise). */
  adminMfaRequired: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [roles, setRoles] = useState<AuthState['roles']>([]);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [invited, setInvited] = useState(true);
  const [aal, setAal] = useState<{ current: Aal; next: Aal }>({ current: 'aal1', next: 'aal1' });
  const [adminMfaRequired, setAdminMfaRequired] = useState(true);
  const lastUserId = useRef<string | null>(null);

  const loadDetails = useCallback(async (s: Session | null) => {
    if (!supabase || !s) {
      setRoles([]);
      setDisplayName(null);
      setInvited(true);
      setAal({ current: 'aal1', next: 'aal1' });
      return;
    }
    // Roles are read for UI routing only; every admin capability is enforced by RLS + MFA in Postgres.
    const [rolesRes, profileRes, aalRes, mfaRes] = await Promise.all([
      supabase.from('user_roles').select('role').eq('user_id', s.user.id),
      supabase.from('profiles').select('display_name, invited_at').eq('id', s.user.id).maybeSingle(),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      supabase.rpc('admin_mfa_required'),
    ]);
    // Anything but an explicit false keeps MFA required (fails closed, e.g. before the migration is applied).
    setAdminMfaRequired(mfaRes.data !== false);
    setRoles((rolesRes.data ?? []).map((r) => r.role as 'admin' | 'owner'));
    setDisplayName(profileRes.data?.display_name ?? null);
    // Only a profile that says "not yet" sends the user to the invitation step. A failed read is not
    // treated as uninvited (the database still refuses everything an uninvited account asks for).
    setInvited(!(profileRes.data && profileRes.data.invited_at === null));
    setAal({ current: (aalRes.data?.currentLevel as Aal) ?? 'aal1', next: (aalRes.data?.nextLevel as Aal) ?? 'aal1' });
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      await loadDetails(data.session);
      if (!active) return;
      lastUserId.current = data.session?.user.id ?? null;
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      // Defer Supabase calls out of the auth callback (supabase-js guidance). The session is published
      // only after roles and MFA level have loaded, so route guards never see a signed-in user with
      // stale roles (which used to bounce a fresh admin sign-in from /admin to /dashboard).
      setTimeout(() => {
        const nextUserId = next?.user.id ?? null;
        if (lastUserId.current !== nextUserId) {
          qc.clear();
          lastUserId.current = nextUserId;
        }
        void loadDetails(next).finally(() => { if (active) setSession(next); });
      }, 0);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadDetails, qc]);

  const value = useMemo<AuthState>(() => ({
    loading,
    session,
    userId: session?.user.id ?? null,
    email: session?.user.email ?? null,
    displayName,
    roles,
    invited,
    aal: aal.current,
    nextAal: aal.next,
    adminMfaRequired,
    // Reads the live session rather than this render's copy, which is still empty right after sign-in.
    refresh: async () => {
      if (!supabase) return;
      const { data } = await supabase.auth.getSession();
      const nextUserId = data.session?.user.id ?? null;
      if (lastUserId.current !== nextUserId) {
        qc.clear();
        lastUserId.current = nextUserId;
      }
      await loadDetails(data.session);
      setSession(data.session);
    },
    signOut: async () => {
      await supabase?.auth.signOut();
      lastUserId.current = null;
      qc.clear();
      setSession(null);
      setRoles([]);
      setDisplayName(null);
      setInvited(true);
      setAal({ current: 'aal1', next: 'aal1' });
    },
  }), [loading, session, displayName, roles, invited, aal, adminMfaRequired, loadDetails, qc]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export const isStaff = (roles: AuthState['roles']) => roles.includes('admin') || roles.includes('owner');

export const homeForRole = (roles: AuthState['roles']) => (isStaff(roles) ? '/admin' : '/dashboard');
