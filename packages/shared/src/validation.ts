/** Client-side validation that mirrors database CHECK constraints, for early, specific feedback. */

export type FieldError = string | null;

export const limits = {
  displayName: { min: 2, max: 40 },
  password: { min: 10 },
  postBody: { max: 4000 },
  commentBody: { max: 2000 },
  rationale: { min: 10, max: 5000 },
  reportReason: { min: 3, max: 1000 },
} as const;

export function validateEmail(value: string): FieldError {
  const v = value.trim();
  if (!v) return 'Enter your email address.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Enter an email address like name@example.com.';
  return null;
}

export function validatePassword(value: string): FieldError {
  if (value.length < limits.password.min) return `Use at least ${limits.password.min} characters.`;
  return null;
}

export function validateDisplayName(value: string): FieldError {
  const v = value.trim();
  if (v.length < limits.displayName.min || v.length > limits.displayName.max) {
    return `Use ${limits.displayName.min}–${limits.displayName.max} characters.`;
  }
  return null;
}

export function validateSlug(value: string): FieldError {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) || value.length > 80) {
    return 'Use lowercase letters, numbers and single hyphens, e.g. price-action-101.';
  }
  return null;
}

export function validateInstrument(value: string): FieldError {
  if (!/^[A-Z0-9./:_-]{1,24}$/.test(value)) return 'Use the ticker in capitals, e.g. BTCUSDT or EUR/USD.';
  return null;
}

export function validatePromoCode(value: string): FieldError {
  if (!/^[A-Z0-9_-]{3,32}$/.test(value)) return 'Codes use 3–32 capital letters, numbers, - or _.';
  return null;
}

/** Plain-text bodies: trims, rejects empty/oversized. Rendering never uses innerHTML. */
export function validateBody(value: string, max: number): FieldError {
  const v = value.trim();
  if (!v) return 'Write something first.';
  if (v.length > max) return `Keep it under ${max} characters (${v.length} now).`;
  return null;
}

/** Decimal price as entered by an admin; returned as a string to preserve precision for numeric(20,8). */
export function parsePrice(value: string): string | null {
  const v = value.trim().replace(/,/g, '');
  if (!/^\d{1,12}(\.\d{1,8})?$/.test(v) || Number(v) <= 0) return null;
  return v;
}

/** Only same-site relative paths are allowed as post-login redirects (prevents open redirects). */
export function safeRedirectPath(value: string | null | undefined, fallback = '/dashboard'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  return value;
}
