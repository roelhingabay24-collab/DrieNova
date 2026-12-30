import { db } from '@/lib/supabase';

/**
 * Payments are direct transfers to the owner's own bank or e-wallet accounts, verified by an admin.
 * No payment gateway or other third-party payment service is used. The server creates the order
 * (price snapshot, promotion, expiry); access is granted only when an admin approves the transfer.
 */
export interface CheckoutInput { kind: 'course' | 'plan'; productId: string; promoCode?: string }

/** Creates a pending bank-transfer order and returns the in-app page where the buyer pays. */
export async function startCheckout(input: CheckoutInput): Promise<string> {
  const { data, error } = await db().rpc('start_bank_transfer', {
    p_kind: input.kind, p_product_id: input.productId, p_promo_code: input.promoCode ?? null,
  });
  if (error) throw new Error(paymentError(error.message));
  return `/checkout/${(data as { order_id: string }).order_id}`;
}

/** The code buyers write in the transfer note. Same format as private.payment_code() in the database. */
export function paymentCode(orderId: string) {
  return `DN-${orderId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

const messages: Record<string, string> = {
  not_signed_in: 'Sign in first.',
  rate_limited: 'Too many checkout attempts. Wait a few minutes and try again.',
  payment_under_review: 'Your payment for this item is already being reviewed. Check its status under Account.',
  already_owned: 'This course is already in your library.',
  product_unavailable: 'This item is no longer for sale.',
  promo_invalid: 'That promo code is not valid for this purchase.',
  promo_exhausted: 'That promo code has been fully used.',
  promo_already_used: 'You have already used that promo code.',
  total_below_minimum: 'The discounted total is below the minimum payment.',
  // Raised for suspended accounts and for accounts that have not redeemed an invitation yet.
  account_inactive: 'Your account cannot buy yet. If you have not entered your invitation code, enter it first; otherwise your account may be suspended, so contact support.',
  order_not_found: 'That order was not found.',
  order_not_pending: 'This order is closed. Start a new purchase from the course or membership page.',
  not_bank_transfer: 'This order is not a bank-transfer order.',
  proof_already_submitted: 'A payment proof for this order is already under review.',
  too_many_attempts: 'Too many proofs were sent for this order. Contact support.',
  account_unavailable: 'That receiving account is no longer available. Choose another one.',
  amount_mismatch: 'The amount must match the order total exactly.',
  paid_on_invalid: 'Enter the date you paid, within the last 30 days.',
  receipt_missing: 'Upload your receipt before submitting.',
  duplicate_reference: 'That reference number was already used for another payment. Check it and try again.',
  submission_not_found: 'That payment was not found. Refresh the list.',
  already_reviewed: 'Another admin already reviewed this payment. Refresh the list.',
  already_paid: 'This order is already paid.',
  order_terminal: 'This order was refunded or disputed and cannot be approved.',
  reason_required: 'Add a note of at least 5 characters.',
  refund_reference_invalid: 'Enter the bank or wallet reference for this refund.',
  refund_order_not_paid: 'This order must be paid before a refund can be recorded.',
  forbidden: 'Admin access with two-step verification is required.',
  duplicate_receipt: 'That receipt was already used for another payment. Upload the receipt for this transfer.',
  receipt_too_large: 'The receipt is over 1 MB. Upload a smaller screenshot or PDF.',
  receipt_type_invalid: 'Upload the receipt as a PNG, JPG, WebP or PDF file.',
  remarks_too_long: 'Remarks can be up to 500 characters.',
  seat_hold_expired: 'The time to pay for this seat has ended. Go back to Mentorship and reserve a seat again. If you already sent the money, contact support.',
  evidence_immutable: 'A sent payment proof cannot be changed.',
};

export function paymentError(raw: string) {
  const code = Object.keys(messages).find((k) => raw.includes(k));
  return code ? messages[code]! : raw || 'Something went wrong. Try again.';
}
