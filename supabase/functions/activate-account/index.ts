import { json, log, preflight, readJson, UUID_RE } from '../_shared/http.ts';
import { withinLimit } from '../_shared/limit.ts';
import { serviceClient } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json(req, 405, { message: 'Method not allowed.' });

  let body: Record<string, unknown>;
  try {
    body = await readJson(req, 2048);
  } catch {
    return json(req, 400, { message: 'Open your account setup link and enter your passwords.' });
  }
  const { setup_id, login_email, current_password, new_password, confirm_password } = body;
  const byEmail = typeof login_email === 'string' && login_email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login_email);
  const byLink = typeof setup_id === 'string' && UUID_RE.test(setup_id);
  const checkOnly = body.check_only === true;
  if (byEmail === byLink || (checkOnly && !byEmail)
    || typeof current_password !== 'string' || !/^Aa1![a-f0-9]{32}$/.test(current_password)) {
    return json(req, 400, { message: 'The setup link or temporary password is invalid or has expired.' });
  }

  const db = serviceClient();
  if (!await withinLimit(db, req, 'activate', 30, 600)) {
    return json(req, 429, { message: 'Too many attempts. Try again in a few minutes.' }, { 'Retry-After': '600' });
  }
  const { data, error } = byEmail
    ? await db.rpc('verify_signin_setup', { p_login_email: login_email, p_temporary_password: current_password })
    : await db.rpc('verify_account_setup', { p_setup_id: setup_id, p_temporary_password: current_password });
  if (error) {
    log('account_setup_verification_failed', { code: error.code });
    return json(req, 503, { message: 'Account setup is unavailable. Try again shortly.' });
  }
  if (!data) return json(req, 400, { message: 'The setup link or temporary password is invalid or has expired.' });
  if (checkOnly) return json(req, 200, { ready: true });
  if (typeof new_password !== 'string' || new_password.length < 10 || new TextEncoder().encode(new_password).length > 72) {
    return json(req, 400, { message: 'Use at least 10 characters and at most 72 bytes for your new password.' });
  }
  if (new_password !== confirm_password) return json(req, 400, { message: 'The new passwords do not match.' });
  if (new_password === current_password) return json(req, 400, { message: 'Choose a password different from the temporary one.' });

  // Only the chosen password reaches Auth. The setup proof is consumed when the account is created.
  const { error: signUpError } = await db.auth.admin.createUser({
    email: data.email, password: new_password, email_confirm: true,
    user_metadata: { invite_code: data.invite_code, account_setup_proof: data.proof },
  });
  if (signUpError) {
    if (signUpError.code === 'weak_password') return json(req, 400, { message: 'Choose a stronger new password.' });
    if (signUpError.status === 429) return json(req, 429, { message: 'Try again in a few minutes.' });
    log('account_setup_signup_failed', { code: signUpError.code });
    return json(req, 400, { message: 'Could not activate this account. Check the invitation or contact the person who issued it.' });
  }

  return json(req, 200, { email: data.email });
});
