const usernameDomain = '@accounts.drienova.invalid';
const usernamePattern = /^[a-z0-9][a-z0-9_-]{2,31}$/i;

export function validateUsername(value: string): string | null {
  return usernamePattern.test(value.trim()) ? null : 'Use 3–32 letters, numbers, hyphens or underscores, starting with a letter or number.';
}

export function signInEmail(value: string): string {
  const login = value.trim().toLowerCase();
  return login.includes('@') ? login : `${login}${usernameDomain}`;
}

export function accountUsername(email: string | null): string | null {
  if (!email?.endsWith(usernameDomain)) return null;
  const username = email.slice(0, -usernameDomain.length);
  return usernamePattern.test(username) ? username : null;
}
