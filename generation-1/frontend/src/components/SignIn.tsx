'use client';
import { useState, useCallback } from 'react';
import { supabase, authConfigured } from '@/lib/supabase';
import { IrisOrbField, type OrbPhase } from '@/components/IrisOrbField';
import { usePresenceSignal } from '@/hooks/usePresenceSignal';
import { Loader2 } from 'lucide-react';

/**
 * Sign-in — Google only.
 *
 * Email and phone were scoped out rather than hidden: both need a third party Iris does
 * not have yet (Supabase's built-in SMTP delivers 2 messages/hour to pre-authorised
 * addresses; SMS is a passthrough to Twilio), and a button that cannot deliver a code is
 * worse than no button. Google needs nothing but an OAuth client.
 *
 * One method is enough for the thing that actually matters: it creates real accounts, and
 * real accounts are what REQUIRE_AUTH=true is waiting on. Adding a method later is a change
 * to this file alone — the session, the token and the backend check are identical.
 */

const GoogleMark = () => (
  <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" aria-hidden>
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
    <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z" />
    <path fill="#EA4335" d="M12 4.75c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.46 14.97.5 12 .5a11 11 0 0 0-9.82 6.55l3.66 2.84c.87-2.6 3.3-4.14 6.16-4.14Z" />
  </svg>
);

export function SignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [orb, setOrb] = useState<OrbPhase>('idle');
  const { volumeLevel, frequencyData } = usePresenceSignal(orb);

  const google = useCallback(async () => {
    if (!supabase) return;
    setBusy(true);
    setError('');
    setOrb('thinking');

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });

    if (error) {
      setError("Couldn't reach Google just now. Try again.");
      setOrb('error');
      setBusy(false);
    }
  }, []);

  if (!authConfigured) {
    return (
      <div className="w-full max-w-sm text-center">
        <h1 className="text-xl font-semibold mb-2">Sign-in isn&apos;t switched on yet</h1>
        <p className="text-sm text-foreground/45 leading-relaxed">
          Enable Google in the Supabase dashboard and run the Row-Level Security migration,
          then add <code className="text-foreground/70">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
          <code className="text-foreground/70">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>. The key
          is only safe to publish once those policies are live.
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col items-center w-full min-h-[70vh] justify-center">
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
        aria-hidden
      >
        <div
          className="w-[min(70vw,360px)] h-[min(70vw,360px)] md:w-[400px] md:h-[400px] -translate-y-[10%]"
          style={{
            WebkitMaskImage: 'radial-gradient(circle, #000 42%, transparent 74%)',
            maskImage: 'radial-gradient(circle, #000 42%, transparent 74%)',
          }}
        >
          <IrisOrbField
            phase={orb}
            volumeLevel={volumeLevel}
            frequencyData={frequencyData}
            showPull={false}
          />
        </div>
      </div>

      <div className="relative z-10 w-full max-w-sm text-center animate-in fade-in duration-700 mt-[min(26vw,190px)] md:mt-[210px]">
        <h1 className="text-2xl font-semibold tracking-tight mb-2">Hi, I&apos;m Iris</h1>
        <p className="text-sm text-foreground/45 mb-9 leading-relaxed">
          Talk to her like a friend who knows your heart.<br />
          She keeps track so you don&apos;t have to.
        </p>

        <button
          onClick={google}
          disabled={busy}
          className="w-full h-13 rounded-full bg-foreground text-background text-sm font-medium inline-flex items-center justify-center gap-2.5 active:scale-[0.98] transition-transform disabled:opacity-40"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><GoogleMark /> Continue with Google</>}
        </button>

        {error && <p className="text-xs text-[#D4776B] mt-3">{error}</p>}

        <p className="text-[11px] text-foreground/25 mt-6 leading-relaxed">
          Iris uses your Google account to sign you in.<br />
          Nothing is posted anywhere on your behalf.
        </p>
      </div>
    </div>
  );
}
