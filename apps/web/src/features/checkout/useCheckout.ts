import { useMutation } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import { useAuth } from '@/lib/auth';
import { startCheckout, type CheckoutInput } from '@/features/payments/provider';

/**
 * Starts a bank-transfer purchase. Access is granted only on the server, after an admin approves
 * the transfer. Never by the browser.
 */
export function useCheckout() {
  const { userId, invited } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  return useMutation({
    mutationFn: async (input: CheckoutInput) => {
      if (!userId) {
        navigate(`/login?next=${encodeURIComponent(location.pathname)}`);
        return null;
      }
      // The database refuses purchases until an invitation is redeemed; send the account to that step
      // instead of showing the refusal.
      if (!invited) {
        navigate(`/invitation?next=${encodeURIComponent(location.pathname)}`);
        return null;
      }
      const path = await startCheckout(input);
      navigate(path);
      return path;
    },
  });
}
