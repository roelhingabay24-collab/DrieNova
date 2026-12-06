/** Money is always integer minor units (centavos). Never use floating point for stored amounts. */

const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 });

export function formatMinor(minor: number, currency: 'PHP' = 'PHP'): string {
  if (!Number.isInteger(minor)) throw new RangeError('Amounts must be integer minor units');
  if (currency !== 'PHP') throw new RangeError('Only PHP is supported');
  return php.format(minor / 100);
}

const phpWhole = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 0, maximumFractionDigits: 0 });

/**
 * Display price for marketing surfaces: whole pesos drop ".00" (₱499), other amounts keep centavos (₱499.50).
 * Use formatMinor wherever the exact amount matters (checkout, receipts, admin).
 */
export function formatPrice(minor: number): string {
  if (!Number.isInteger(minor)) throw new RangeError('Amounts must be integer minor units');
  return minor % 100 === 0 ? phpWhole.format(minor / 100) : formatMinor(minor);
}

/**
 * Parses an admin-entered peso amount ("1,499", "1499.5", "₱1,499.00") into centavos using string
 * arithmetic only. Returns null for anything ambiguous: negatives, >2 decimals, letters, empty.
 */
export function parsePesoToMinor(input: string): number | null {
  const cleaned = input.trim().replace(/^₱\s*/, '').replace(/,/g, '');
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? '').padEnd(2, '0'));
  return whole * 100 + fraction;
}
