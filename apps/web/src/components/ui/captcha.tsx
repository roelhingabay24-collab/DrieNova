import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Cloudflare Turnstile, checked by Supabase Auth ("Bot and abuse protection" in the Supabase dashboard).
 * The widget only runs when the build has VITE_TURNSTILE_SITE_KEY. Without it, forms work exactly as
 * before, so the order of setup is: site key in Cloudflare build variables → deploy → turn captcha on in
 * Supabase. Turning it on in Supabase first would refuse every sign-in. See docs/deployment.md.
 */
const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() || undefined;
export const captchaEnabled = Boolean(SITE_KEY);

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface Turnstile {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window { turnstile?: Turnstile }
}

let loading: Promise<Turnstile> | null = null;
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile_missing')));
    script.onerror = () => { loading = null; reject(new Error('turnstile_blocked')); };
    document.head.appendChild(script);
  });
  return loading;
}

export interface Captcha {
  /** Place this inside the form. Renders nothing when captcha is off. */
  widget: ReactNode;
  /** The one-time token to send to Supabase Auth, or undefined when captcha is off. */
  token: string | undefined;
  /** A message for the form when the check is not done yet, or null when it may be submitted. */
  pending: string | null;
  /** Tokens work once: call after every Auth request that used one. */
  reset: () => void;
}

export function useCaptcha(): Captcha {
  const box = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [token, setToken] = useState<string | undefined>(undefined);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!SITE_KEY || !box.current) return;
    let live = true;
    const el = box.current;
    loadTurnstile().then((t) => {
      if (!live) return;
      widgetId.current = t.render(el, {
        sitekey: SITE_KEY,
        theme: 'dark',
        size: 'flexible',
        appearance: 'interaction-only',
        callback: (value: string) => { setToken(value); setFailed(false); },
        'expired-callback': () => setToken(undefined),
        'error-callback': () => { setToken(undefined); setFailed(true); },
      });
    }, () => live && setFailed(true));
    return () => {
      live = false;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, []);

  const reset = useCallback(() => {
    setToken(undefined);
    if (widgetId.current) window.turnstile?.reset(widgetId.current);
  }, []);

  if (!SITE_KEY) return { widget: null, token: undefined, pending: null, reset };
  return {
    widget: <div ref={box} className="min-h-0 empty:hidden" />,
    token,
    pending: token ? null : failed
      ? 'The security check could not load. Turn off content blockers for this site, reload, and try again.'
      : 'The security check is still running. Wait a moment, then try again.',
    reset,
  };
}

/** Supabase answers this way when a captcha token is missing, used or expired. */
export const isCaptchaError = (message: string | undefined) => /captcha/i.test(message ?? '');
export const CAPTCHA_RETRY = 'The security check expired. Try again.';
