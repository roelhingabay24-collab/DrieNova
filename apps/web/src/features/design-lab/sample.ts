// SAMPLE DATA for design exploration only. Not real trades, members, courses or results.
const DAY = 86_400_000;
const at = (d: number) => new Date(Date.now() + d * DAY).toISOString();

export const member = { name: 'Ana', membershipEnds: at(4), streakDays: 6 };

export type SampleTrade = {
  id: string; instrument: string; direction: 'long' | 'short'; timeframe: string; entry: string; targets: string[]; stop: string;
  rationale: string; status: 'open' | 'closed' | 'cancelled'; publishedAt: string; expiresAt: string; session: 'Asia' | 'London' | 'New York';
  update?: { label: string; text: string; at: string };
};

export const trades: SampleTrade[] = [
  { id: 't1', instrument: 'EUR/USD', direction: 'long', timeframe: '1H', entry: '1.0842', targets: ['1.0905', '1.0960'], stop: '1.0798', session: 'London',
    rationale: 'Swept the Asian low, then reclaimed the range. Entry on the retest; wrong below the sweep.', status: 'open', publishedAt: at(-0.2), expiresAt: at(29.8) },
  { id: 't2', instrument: 'BTCUSDT', direction: 'long', timeframe: '4H', entry: '64,250', targets: ['66,000', '67,800'], stop: '62,900', session: 'Asia',
    rationale: 'Higher low held at the prior range high. Invalid below 62,900.', status: 'open', publishedAt: at(-3), expiresAt: at(27),
    update: { label: 'Note', text: 'Stop moved to entry after the first push.', at: at(-1) } },
  { id: 't3', instrument: 'XAU/USD', direction: 'short', timeframe: '15m', entry: '2,412.5', targets: ['2,398.0'], stop: '2,421.0', session: 'New York',
    rationale: 'Failed breakout above the NY open high; looking for a return into value.', status: 'closed', publishedAt: at(-9), expiresAt: at(21),
    update: { label: 'Stopped out', text: 'Stopped out on the CPI spike.', at: at(-8.8) } },
  { id: 't4', instrument: 'GBP/JPY', direction: 'short', timeframe: '1H', entry: '192.40', targets: ['191.20'], stop: '193.05', session: 'London',
    rationale: 'Lower high under the weekly level, momentum fading.', status: 'closed', publishedAt: at(-26), expiresAt: at(4),
    update: { label: 'Target hit', text: 'First target reached; rest closed at breakeven.', at: at(-25) } },
];

export const course = {
  title: 'Price Action 101', completed: 5, total: 8,
  next: { title: 'Invalidation levels', minutes: 7, chapter: 'Managing the trade' },
  lessons: [
    { title: 'Reading a candle', minutes: 5, done: true },
    { title: 'Market structure', minutes: 9, done: true },
    { title: 'Liquidity sweeps', minutes: 8, done: true },
    { title: 'Ranges and retests', minutes: 6, done: true },
    { title: 'Entries on the retest', minutes: 7, done: true },
    { title: 'Invalidation levels', minutes: 7, done: false },
    { title: 'Scaling out', minutes: 6, done: false },
    { title: 'Journaling the trade', minutes: 5, done: false },
  ],
};

export const discussions = [
  { id: 'd1', author: 'Marco', space: 'Setups', at: at(-0.05), body: 'Was the EUR/USD retest valid if the candle closed back inside the range? Still learning where the line is.', replies: 4 },
  { id: 'd2', author: 'Liza', space: 'Journal', at: at(-0.4), body: 'Week 3 of journaling every trade. Biggest change: I stopped moving my stop.', replies: 11 },
  { id: 'd3', author: 'Paolo', space: 'Questions', at: at(-1.2), body: 'How do you size a position when the stop is far from entry?', replies: 7 },
];

export const sessions = [
  { name: 'Asia' as const, startsPHT: 7, endsPHT: 16 },
  { name: 'London' as const, startsPHT: 15, endsPHT: 24 },
  { name: 'New York' as const, startsPHT: 20.5, endsPHT: 29 },
];

export const daysLeft = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / DAY));
export const ago = (iso: string) => {
  const h = (Date.now() - new Date(iso).getTime()) / 3_600_000;
  return h < 1 ? `${Math.max(1, Math.round(h * 60))}m ago` : h < 24 ? `${Math.round(h)}h ago` : `${Math.round(h / 24)}d ago`;
};

/** Greeting from the hour in Manila, so copy never contradicts the clock. */
export const greeting = (d = new Date()) => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', hour: 'numeric', hour12: false }).format(d));
  return h < 5 ? 'Hello' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};
