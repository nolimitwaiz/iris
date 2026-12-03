'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { IrisOrbField } from '@/components/IrisOrbField';

/**
 * Where Google sends the user back to.
 *
 * The client is created with detectSessionInUrl, so the SDK consumes the fragment on load
 * and this page only has to wait for the session to exist, then route by role. Role comes
 * from app_metadata — the half of the token a user cannot write — so a patient cannot land
 * on the clinician side by editing their own profile.
 */
export default function AuthCallback() {
  const router = useRouter();
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabase) { router.replace('/'); return; }

    let cancelled = false;

    supabase.auth.getSession().then(({ data, error }) => {
      if (cancelled) return;
      if (error || !data.session) {
        setError('That sign-in did not complete. Please try again.');
        setTimeout(() => router.replace('/'), 2200);
        return;
      }
      const user = data.session.user;
      const isProvider = user.app_metadata?.role === 'provider';

      localStorage.setItem('iris_role', isProvider ? 'provider' : 'patient');
      localStorage.setItem(isProvider ? 'iris_provider_id' : 'iris_patient_id', user.id);
      const name = (user.user_metadata?.full_name as string) || user.email || '';
      if (name) localStorage.setItem(isProvider ? 'iris_provider_name' : 'iris_patient_name', name);

      router.replace(isProvider ? '/provider' : '/patient/record');
    });

    return () => { cancelled = true; };
  }, [router]);

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col items-center justify-center px-6">
      <div className="h-[220px] w-[220px]">
        <IrisOrbField phase={error ? 'error' : 'thinking'} />
      </div>
      <p className={`text-sm -mt-4 ${error ? 'text-[#D4776B]' : 'text-foreground/40'}`}>
        {error || 'Signing you in…'}
      </p>
    </div>
  );
}
