'use client';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { patientApi } from '@/lib/api';
import { IrisOrbField, type OrbPhase } from '@/components/IrisOrbField';
import { SignIn } from '@/components/SignIn';
import { authConfigured } from '@/lib/supabase';
import { usePresenceSignal } from '@/hooks/usePresenceSignal';
import { Loader2, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

type Step = 'checking' | 'welcome' | 'role' | 'identify' | 'listen' | 'returning';

/**
 * Entry.
 *
 * Deliberately not a profile form. Iris infers name, age, weight and the rest from
 * ordinary conversation — the extractor already does this — so asking a patient to fill
 * five fields before they can speak is asking them to be a data-entry clerk. What remains
 * is the one thing that genuinely needs consent: permission to listen.
 */
export default function WelcomePage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('checking');
  const [role, setRole] = useState<'patient' | 'provider'>('patient');
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [issuedPin, setIssuedPin] = useState('');
  const [returningName, setReturningName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [orb, setOrb] = useState<OrbPhase>('idle');
  const { volumeLevel, frequencyData } = usePresenceSignal(orb);

  useEffect(() => {
    const r = localStorage.getItem('iris_role');
    const id = localStorage.getItem('iris_patient_id') || localStorage.getItem('iris_provider_id');
    const saved = localStorage.getItem('iris_patient_name') || localStorage.getItem('iris_provider_name');
    if (!r || !id) { setStep('welcome'); return; }
    if (r === 'provider') { setReturningName(saved || 'Doctor'); setStep('returning'); return; }
    patientApi.checkPatientExists(id)
      .then((res: any) => {
        if (res?.exists) { setReturningName(res.name || saved || ''); setStep('returning'); }
        else { localStorage.clear(); setStep('welcome'); }
      })
      .catch(() => { localStorage.clear(); setStep('welcome'); });
  }, []);

  // Step → phase. Colour coding on the home screen must mean something, not sit on idle.
  useEffect(() => {
    if (busy) return;
    if (error && step === 'identify') { setOrb('error'); return; }
    if (step === 'listen') { setOrb('listening'); return; }
    if (step === 'returning') { setOrb('speaking'); return; }
    if (step === 'identify' && (name.trim() || pin.trim())) { setOrb('listening'); return; }
    if (step === 'role') { setOrb('idle'); return; }
    setOrb('idle');
  }, [step, busy, error, name, pin]);

  const enter = useCallback(() => {
    router.push(localStorage.getItem('iris_role') === 'provider' ? '/provider' : '/patient/record');
  }, [router]);

  const submit = useCallback(async () => {
    setError('');
    if (mode === 'register' && !name.trim()) { setError('What should Iris call you?'); return; }
    if (mode === 'login' && pin.trim().length < 4) { setError('Enter your PIN'); return; }
    setBusy(true);
    setOrb('thinking');
    try {
      if (mode === 'register') {
        const res: any = await patientApi.registerPatient({ name: name.trim() });
        const id = res?.patientId || res?.id || res?.providerId;
        if (!id) throw new Error('no id');
        localStorage.setItem('iris_role', role);
        localStorage.setItem(role === 'provider' ? 'iris_provider_id' : 'iris_patient_id', id);
        localStorage.setItem(role === 'provider' ? 'iris_provider_name' : 'iris_patient_name', name.trim());
        if (res?.pin) setIssuedPin(String(res.pin));
        setStep('listen');
      } else {
        const res: any = await patientApi.verifyCode(pin.trim());
        if (!res?.patientId) throw new Error('bad pin');
        localStorage.setItem('iris_role', 'patient');
        localStorage.setItem('iris_patient_id', res.patientId);
        if (res.name) localStorage.setItem('iris_patient_name', res.name);
        enter();
      }
    } catch {
      setError(mode === 'register' ? "Couldn't set that up. Try again." : "That PIN didn't match.");
      setOrb('error');
    }
    setBusy(false);
  }, [mode, name, pin, role, enter]);

  const grantMic = useCallback(async () => {
    setOrb('listening');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach(t => t.stop());
      localStorage.setItem('iris_voice_enabled', 'true');
    } catch {
      localStorage.setItem('iris_voice_enabled', 'false');
    }
    setTimeout(enter, 500);
  }, [enter]);

  const skipMic = useCallback(() => {
    localStorage.setItem('iris_voice_enabled', 'false');
    enter();
  }, [enter]);

  if (authConfigured && (step === 'welcome' || step === 'role' || step === 'identify')) {
    return (
      <div className="min-h-dvh bg-background text-foreground flex flex-col items-center justify-center px-6">
        <SignIn />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col items-center justify-center px-6 relative overflow-hidden">
      {/* Full-bleed field — no boxed canvas. Soft radial mask kills the square edge. */}
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
        aria-hidden
      >
        <div
          className="w-[min(72vw,380px)] h-[min(72vw,380px)] md:w-[420px] md:h-[420px] -translate-y-[8%]"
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

      <div className="relative z-10 w-full max-w-sm text-center mt-[min(28vw,200px)] md:mt-[220px]">
        {step === 'checking' && (
          <Loader2 className="w-4 h-4 animate-spin text-foreground/20 mx-auto" />
        )}

        {step === 'welcome' && (
          <div className="animate-in fade-in duration-700">
            <h1 className="text-2xl font-semibold tracking-tight mb-2">Hi, I&apos;m Iris</h1>
            <p className="text-sm text-foreground/45 mb-9 leading-relaxed">
              Talk to her like a friend who knows your heart.<br />
              She keeps track so you don&apos;t have to.
            </p>
            <button
              onClick={() => setStep('role')}
              className="h-12 px-9 rounded-full bg-[#E8783A] text-white text-sm font-medium active:scale-[0.97] transition-transform"
            >
              Start
            </button>
          </div>
        )}

        {step === 'role' && (
          <div className="animate-in fade-in slide-in-from-bottom-3 duration-500 space-y-3">
            <p className="text-sm text-foreground/45 mb-6">Who are you?</p>
            {([
              { r: 'patient' as const, label: 'I have heart failure', sub: 'Iris follows how you’re doing' },
              { r: 'provider' as const, label: 'I’m a clinician', sub: 'Follow your patients' },
            ]).map(o => (
              <button
                key={o.r}
                onClick={() => { setRole(o.r); setMode('register'); setStep('identify'); }}
                className="w-full text-left px-5 py-4 rounded-2xl border border-foreground/[0.08] hover:border-[#E8783A]/40 transition-colors active:scale-[0.98]"
              >
                <div className="text-sm font-medium">{o.label}</div>
                <div className="text-xs text-foreground/40 mt-0.5">{o.sub}</div>
              </button>
            ))}
          </div>
        )}

        {step === 'identify' && (
          <div className="animate-in fade-in slide-in-from-bottom-3 duration-500">
            <p className="text-sm text-foreground/45 mb-6">
              {mode === 'register' ? 'What should Iris call you?' : 'Enter your PIN'}
            </p>
            <input
              value={mode === 'register' ? name : pin}
              onChange={e => (mode === 'register' ? setName(e.target.value) : setPin(e.target.value))}
              onKeyDown={e => { if (e.key === 'Enter') submit(); }}
              placeholder={mode === 'register' ? 'your name' : '••••'}
              inputMode={mode === 'register' ? 'text' : 'numeric'}
              autoFocus
              className="w-full h-13 px-5 rounded-full bg-foreground/[0.03] border border-foreground/[0.08] outline-none text-center text-sm focus:border-[#E8783A]/50 transition-colors"
            />
            {error && <p className="text-xs text-[#D4776B] mt-3">{error}</p>}
            <button
              onClick={submit}
              disabled={busy}
              className="w-full h-12 mt-4 rounded-full bg-[#E8783A] text-white text-sm font-medium active:scale-[0.97] transition-transform disabled:opacity-40 inline-flex items-center justify-center gap-2"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <>Continue <ArrowRight className="w-4 h-4" /></>}
            </button>
            <button
              onClick={() => { setMode(m => (m === 'register' ? 'login' : 'register')); setError(''); }}
              className="text-xs text-foreground/35 hover:text-foreground/60 mt-4"
            >
              {mode === 'register' ? 'I already have a PIN' : 'I’m new here'}
            </button>
          </div>
        )}

        {step === 'listen' && (
          <div className="animate-in fade-in slide-in-from-bottom-3 duration-500">
            {issuedPin && (
              <div className="mb-7">
                <p className="text-[11px] uppercase tracking-[0.14em] text-foreground/30 mb-1">your PIN</p>
                <p className="text-2xl font-semibold tracking-[0.3em] text-[#E8783A]">{issuedPin}</p>
                <p className="text-[11px] text-foreground/30 mt-1">Save this — it signs you in elsewhere</p>
              </div>
            )}
            <h2 className="text-lg font-medium mb-2">Can Iris listen?</h2>
            <p className="text-sm text-foreground/45 leading-relaxed mb-8">
              How you sound carries real signal — breathlessness, effort, strain. If you let
              Iris hear you, she picks that up while you talk, and you never have to measure
              anything. You can turn it off any time in settings.
            </p>
            <button
              onClick={grantMic}
              className="w-full h-12 rounded-full bg-[#48B06E] text-white text-sm font-medium active:scale-[0.97] transition-transform"
            >
              Allow microphone
            </button>
            <button onClick={skipMic} className="text-xs text-foreground/35 hover:text-foreground/60 mt-4">
              Not now — I’ll type
            </button>
          </div>
        )}

        {step === 'returning' && (
          <div className="animate-in fade-in duration-700">
            <h1 className="text-xl font-medium mb-1">
              {returningName ? `Welcome back, ${returningName.trim().split(/\s+/)[0]}` : 'Welcome back'}
            </h1>
            <p className="text-sm text-foreground/40 mb-8">Pick up where you left off.</p>
            <button
              onClick={enter}
              className="h-12 px-9 rounded-full bg-[#E8783A] text-white text-sm font-medium active:scale-[0.97] transition-transform"
            >
              Continue
            </button>
            <button
              onClick={() => { localStorage.clear(); setStep('welcome'); }}
              className={cn('block mx-auto text-xs text-foreground/30 hover:text-foreground/60 mt-5')}
            >
              Not you?
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
