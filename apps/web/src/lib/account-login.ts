const usernameDomain = '@accounts.drienova.invalid';
const usernamePattern = /^[a-z0-9][a-z0-9_-]{2,31}$/i;

/** The username of an account that staff made before Google sign-in, or null for an account with a real address. */
export function accountUsername(email: string | null): string | null {
  if (!email?.endsWith(usernameDomain)) return null;
  const username = email.slice(0, -usernameDomain.length);
  return usernamePattern.test(username) ? username : null;
}
