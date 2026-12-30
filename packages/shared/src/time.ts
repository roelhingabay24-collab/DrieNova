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

/** Turns a date ("2027-01-05") and a time ("19:30") typed in Manila time into a UTC timestamp; null if either is not valid. */
export function manilaToIso(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  // The Philippines has no daylight saving time, so the offset is always +08:00.
  const at = new Date(`${date}T${time}:00+08:00`);
  return Number.isNaN(at.getTime()) || isoToManila(at).date !== date ? null : at.toISOString();
}

/** The reverse: the Manila date and 24-hour time of a timestamp, for date and time inputs. */
export function isoToManila(value: string | Date): { date: string; time: string } {
  const shifted = new Date(toDate(value).getTime() + 8 * 3_600_000).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

const dayFmt = new Intl.DateTimeFormat('en-PH', { timeZone: DISPLAY_TIME_ZONE, weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('en-PH', { timeZone: DISPLAY_TIME_ZONE, hour: 'numeric', minute: '2-digit' });

/** "Tue, Jan 5, 2027, 7:00 pm to 7:50 pm PHT" */
export function formatTimeRange(start: string | Date, end: string | Date): string {
  const [from, to] = [toDate(start), toDate(end)];
  const sameDay = isoToManila(from).date === isoToManila(to).date;
  return `${dayFmt.format(from)}, ${timeFmt.format(from)} to ${sameDay ? '' : `${dayFmt.format(to)}, `}${timeFmt.format(to)} PHT`;
}

/** "50 minutes", "1 hour 30 minutes" */
export function formatLength(start: string | Date, end: string | Date): string {
  const total = Math.round((toDate(end).getTime() - toDate(start).getTime()) / 60_000);
  const [h, m] = [Math.floor(total / 60), total % 60];
  return [h ? `${h} ${h === 1 ? 'hour' : 'hours'}` : '', m ? `${m} ${m === 1 ? 'minute' : 'minutes'}` : ''].filter(Boolean).join(' ') || '0 minutes';
}
