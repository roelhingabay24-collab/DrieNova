import { formatLength, formatTimeRange, isoToManila, manilaToIso } from '@drienova/shared';
import { describe, expect, it } from 'vitest';
import { mentorshipError } from '@/features/mentorship/errors';
import { bookingState, canMove, type Booking } from '@/features/mentorship/queries';

const now = Date.parse('2027-01-05T04:00:00Z');
const at = (h: number) => new Date(now + h * 3_600_000).toISOString();
const make = (over: Partial<Booking> = {}, proofs: string[] = [], start = 48): Booking => ({
  id: 'b', status: 'held', moves: 0, free_move: false, order_id: 'o',
  mentorship_sessions: { id: 's', topic: 'Sample', starts_at: at(start), ends_at: at(start + 1), cancel_reason: null },
  orders: { total_minor: 50000, status: 'pending', expires_at: at(10), payment_submissions: proofs.map((status, i) => ({ status, created_at: at(-10 + i) })) },
  ...over,
});

describe('Manila date and time', () => {
  it('round-trips, including times that fall on another UTC day', () => {
    expect(manilaToIso('2027-01-05', '07:30')).toBe('2027-01-04T23:30:00.000Z');
    expect(isoToManila('2027-01-04T23:30:00Z')).toEqual({ date: '2027-01-05', time: '07:30' });
  });
  it.each([['', '07:00'], ['2027-01-05', ''], ['2027-02-30', '07:00'], ['2027-01-05', '25:00'], ['5/1/2027', '07:00']])('refuses %s %s', (d, t) => expect(manilaToIso(d, t)).toBeNull());
  it('writes the range and the length in words', () => {
    expect(formatTimeRange('2027-01-05T11:00:00Z', '2027-01-05T11:50:00Z')).toMatch(/Jan 5, 2027, 7:00\spm to 7:50\spm PHT/i);
    expect(formatTimeRange('2027-01-05T15:00:00Z', '2027-01-05T17:00:00Z')).toMatch(/to Wed, Jan 6, 2027, 1:00/);
    expect([formatLength(at(0), at(1.5)), formatLength(at(0), at(2)), formatLength(at(0), at(50 / 60))]).toEqual(['1 hour 30 minutes', '2 hours', '50 minutes']);
  });
});

describe('booking state', () => {
  it('follows the newest payment proof', () => {
    expect(bookingState(make(), now)).toBe('pay');
    expect(bookingState(make({}, ['submitted']), now)).toBe('review');
    expect(bookingState(make({}, ['rejected']), now)).toBe('rejected');
    expect(bookingState(make({}, ['rejected', 'submitted']), now)).toBe('review');
  });
  it('hides a seat whose time to pay ended, but never one being checked', () => {
    const late = { ...make().orders, expires_at: at(-1) };
    expect(bookingState(make({ orders: late }), now)).toBe('over');
    expect(bookingState(make({ orders: { ...late, payment_submissions: [{ status: 'submitted', created_at: at(-2) }] } }), now)).toBe('review');
    expect(bookingState(make({ status: 'confirmed' }, [], -3), now)).toBe('over');
    expect(bookingState(make({ status: 'credit' }, [], -3), now)).toBe('credit');
  });
  it('offers a move only when the database would allow it', () => {
    expect(canMove(make({ status: 'confirmed' }), now)).toBe(true);
    expect(canMove(make({ status: 'confirmed', moves: 1 }), now)).toBe(false);
    expect(canMove(make({ status: 'confirmed' }, [], 23), now)).toBe(false);
    expect(canMove(make({ status: 'confirmed', moves: 1, free_move: true }, [], 2), now)).toBe(true);
    expect(canMove(make(), now)).toBe(false);
  });
});

it('explains server codes in plain words and never shows a raw one', () => {
  expect(mentorshipError({ message: 'session_full' })).toMatch(/now full/);
  expect(mentorshipError({ code: 'PGRST202', message: 'x' })).toMatch(/not set up/);
  expect(mentorshipError({ message: 'relation "x" violates y' })).toBe('Something went wrong. Try again.');
});
