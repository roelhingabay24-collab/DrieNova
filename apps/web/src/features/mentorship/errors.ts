import { NOT_SET_UP } from '@/lib/supabase';

const messages: Record<string, string> = {
  mentorship_off: 'Group mentorship is not open right now.',
  session_unavailable: 'That session is no longer open. Choose another one.',
  session_full: 'That session is now full. Choose another one.',
  already_booked: 'You already have a seat in that session.',
  booking_in_progress: 'You already have a seat waiting for payment. Pay for it or give it up first.',
  credit_available: 'You already paid for a session that was cancelled. Use “Move here” to choose a new one for free.',
  payment_under_review: 'Your payment is being checked, so this seat cannot be given up now.',
  booking_not_found: 'That booking was not found. Refresh the page.',
  move_costs_more: 'That session costs more than you paid. Choose one with the same or a lower price.',
  move_used: 'You have already used your free move. Contact support if you need another.',
  move_too_late: 'A session can be moved up to 24 hours before it starts.',
  topic_invalid: 'Write a topic of 3 to 80 characters.',
  note_too_long: 'Keep the text to 500 characters.',
  request_time_invalid: 'Choose a future time within the next 90 days.',
  request_pending: 'You already have a request waiting for an answer.',
  too_many_requests: 'You have sent several requests today. Try again tomorrow.',
  request_not_found: 'That request was already answered or withdrawn. Refresh the page.',
  link_missing: 'The mentor has not added the meeting link yet. This page checks again by itself.',
  link_closed: 'The meeting link is not open at this time.',
  rate_limited: 'Too many attempts. Wait a few minutes and try again.',
  account_inactive: 'Your account cannot do this yet. Contact support.',
  // Staff
  description_too_long: 'Keep the description to 1,000 characters.',
  price_invalid: 'The price is below the smallest payment allowed (checkout_min_total_minor in Settings).',
  session_time_invalid: 'The end time must be after the start time, and a session can last up to 8 hours.',
  seats_invalid: 'Enter 1 to 500 seats.',
  session_in_past: 'Choose a time in the future.',
  session_overlap: 'This overlaps with another session you already have.',
  seats_below_taken: 'More seats than that are already taken.',
  session_closed: 'That session has ended or was cancelled.',
  link_invalid: 'Paste a Google Meet or Zoom link that starts with https://',
  requester_inactive: 'That member’s account is not active, so this request cannot be accepted.',
  payments_waiting: 'A payment for this session is waiting to be checked. Check it in Payments first.',
  reason_required: 'Write a reason of at least 5 characters.',
  forbidden: 'Admin access with two-step verification is required.',
};

export function mentorshipError(error: unknown): string {
  const { message = '', code = '' } = (error ?? {}) as { message?: string; code?: string };
  if (['PGRST202', 'PGRST205', '42P01', '42883'].includes(code)) return NOT_SET_UP;
  const key = Object.keys(messages).find((k) => message.includes(k));
  return key ? messages[key]! : 'Something went wrong. Try again.';
}
