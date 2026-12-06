/** Timestamps are stored in UTC and displayed in Asia/Manila. */
export const DISPLAY_TIME_ZONE = 'Asia/Manila';

const dateFmt = new Intl.DateTimeFormat('en-PH', { timeZone: DISPLAY_TIME_ZONE, year: 'numeric', month: 'short', day: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-PH', {
  timeZone: DISPLAY_TIME_ZONE, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

const toDate = (value: string | Date) => (value instanceof Date ? value : new Date(value));

export function formatDate(value: string | Date): string {
  return dateFmt.format(toDate(value));
}

export function formatDateTime(value: string | Date): string {
  return `${dateTimeFmt.format(toDate(value))} PHT`;
}

export const DAY_MS = 86_400_000;

/** Whole days remaining, rounded up, never negative. */
export function daysUntil(value: string | Date, now: Date = new Date()): number {
  return Math.max(0, Math.ceil((toDate(value).getTime() - now.getTime()) / DAY_MS));
}
