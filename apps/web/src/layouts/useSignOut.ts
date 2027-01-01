import { useNavigate } from 'react-router';
import { useAuth } from '@/lib/auth';

export function useSignOut() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  return async () => { await signOut(); navigate('/'); };
}
