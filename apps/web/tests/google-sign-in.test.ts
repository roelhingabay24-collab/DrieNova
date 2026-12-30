import { describe, expect, it } from 'vitest';
import { callbackProblem, COULD_NOT_FINISH } from '@/features/auth/google';

describe('what Google sign-in reports when it comes back without a session', () => {
  it('names the cases a person can act on, in the query or after the "#"', () => {
    expect(callbackProblem('?error=access_denied&error_description=x', '')).toMatch(/cancelled/);
    expect(callbackProblem('', '#error=access_denied')).toMatch(/cancelled/);
    expect(callbackProblem('?error=access_denied&error_code=signup_disabled', '')).toMatch(/closed/);
    expect(callbackProblem('?error=access_denied&error_code=user_banned', '')).toMatch(/cannot sign in/);
  });
  it('never shows the text from the address', () => {
    expect(callbackProblem('?error=server_error&error_description=Call+0900', '')).toBe(COULD_NOT_FINISH);
  });
  it('reports a token that gave no session, and stays quiet on a plain visit', () => {
    expect(callbackProblem('', '#id_token=used&state=x')).toBe(COULD_NOT_FINISH);
    expect(callbackProblem('', '')).toBeNull();
  });
});
