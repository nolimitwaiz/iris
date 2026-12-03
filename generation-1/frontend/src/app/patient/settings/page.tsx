'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { patientApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { ChevronLeft, Volume2, Sun, Moon, Monitor, Type, Bell, Shield, Trash2 } from 'lucide-react';
import { useTheme, type ThemeChoice } from '@/lib/theme';

const THEME_OPTIONS: Array<{ v: ThemeChoice; icon: typeof Sun; label: string }> = [
  { v: 'system', icon: Monitor, label: 'System' },
  { v: 'light', icon: Sun, label: 'Light' },
  { v: 'dark', icon: Moon, label: 'Dark' },
];

export default function SettingsPage() {
  const router = useRouter();
  const { choice, resolved, choose } = useTheme();
  const [patientId, setPatientId] = useState('');
  const [settings, setSettings] = useState<any>({ autonomy_level: 'balanced' });
  const [uiPrefs, setUiPrefs] = useState<any>({});
  // Defaults to on, but only after mount — reading storage during render splits SSR.
  const [heyIris, setHeyIris] = useState(false);

  useEffect(() => {
    const id = localStorage.getItem('iris_patient_id');
    if (!id) { router.push('/'); return; }
    setPatientId(id);
    setHeyIris(localStorage.getItem('iris_hey_iris') !== 'false');

    fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/patient/${id}/settings`)
      .then(r => r.json()).then(setSettings).catch(() => {});

    fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/patient/${id}`)
      .then(r => r.json()).then(p => setUiPrefs(p.ui_preferences || {})).catch(() => {});
  }, [router]);

  const saveSetting = (key: string, value: string) => {
    const updated = { ...settings, [key]: value };
    setSettings(updated);
    fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/patient/${patientId}/settings`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [key]: value }),
    }).catch(() => {});
  };

  const saveUiPref = (key: string, value: string) => {
    const updated = { ...uiPrefs, [key]: value };
    setUiPrefs(updated);
    // Save to patient record via update
    fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/patient/name`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patientId, name: localStorage.getItem('iris_patient_name'), ui_preferences: updated }),
    }).catch(() => {});
  };

  const signOut = () => { localStorage.clear(); router.push('/'); };

  return (
    <div className="px-5 pt-[max(20px,env(safe-area-inset-top))] pb-20 max-w-lg mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-8">
        <button onClick={() => router.back()} className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-muted transition-colors">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h1 className="text-xl font-bold">Settings</h1>
      </div>

      <div className="space-y-6">
        {/* Appearance — this used to POST a preference nothing ever read. */}
        <section>
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">Appearance</div>
          <div className="grid grid-cols-3 gap-2">
            {THEME_OPTIONS.map(t => (
              <button
                key={t.v}
                onClick={() => choose(t.v)}
                className={cn('p-3 rounded-xl border-2 text-center transition-all active:scale-95',
                  choice === t.v ? 'border-primary bg-primary/5' : 'border-border')}
              >
                <t.icon className={cn('w-4 h-4 mx-auto mb-1', choice === t.v ? 'text-primary' : 'text-muted-foreground')} />
                <span className="text-xs font-medium">{t.label}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            {choice === 'system'
              ? `Following your device — currently ${resolved}.`
              : `Always ${choice}, whatever your device is set to.`}
          </p>
        </section>

        {/* Text Size */}
        <section>
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">Text Size</div>
          <div className="grid grid-cols-3 gap-2">
            {[{ v: 'normal', label: 'Normal', size: 'text-sm' }, { v: 'large', label: 'Large', size: 'text-base' }, { v: 'xlarge', label: 'Extra Large', size: 'text-lg' }].map(t => (
              <button key={t.v} onClick={() => saveUiPref('fontSize', t.v)}
                className={cn("p-3 rounded-xl border-2 text-center transition-all active:scale-95",
                  (uiPrefs.fontSize || 'normal') === t.v ? "border-primary bg-primary/5" : "border-border")}>
                <span className={cn("font-medium", t.size)}>{t.label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Voice */}
        <section>
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">Iris Voice</div>
          <div className="space-y-2">
            {[{ v: 'en-US-Neural2-F', label: 'Female (warm)' }, { v: 'en-US-Neural2-H', label: 'Female (professional)' }, { v: 'en-US-Neural2-D', label: 'Male (deep)' }, { v: 'en-US-Neural2-A', label: 'Male (neutral)' }].map(voice => (
              <button key={voice.v} onClick={() => saveUiPref('voice', voice.v)}
                className={cn("w-full flex items-center gap-3 p-3 rounded-xl border-2 transition-all active:scale-[0.98]",
                  (uiPrefs.voice || 'en-US-Neural2-F') === voice.v ? "border-primary bg-primary/5" : "border-border")}>
                <Volume2 className="w-4 h-4 text-muted-foreground" />
                <span className="text-sm font-medium">{voice.label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Hey Iris */}
        <section>
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">Wake Word</div>
          {/* Read from state, not from localStorage during render: the old version made
              the server and client disagree on first paint, and — because nothing held the
              value — the switch never moved when you pressed it. */}
          <button
            onClick={() => {
              const next = !heyIris;
              setHeyIris(next);
              localStorage.setItem('iris_hey_iris', String(next));
            }}
            role="switch"
            aria-checked={heyIris}
            className="w-full flex items-center justify-between p-3 rounded-xl border-2 border-border"
          >
            <div className="flex items-center gap-3">
              <Bell className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm font-medium">&quot;Hey Iris&quot;</span>
            </div>
            <div className={cn('w-10 h-6 rounded-full transition-all flex items-center px-0.5',
              heyIris ? 'bg-primary justify-end' : 'bg-muted justify-start')}>
              <div className="w-5 h-5 rounded-full bg-white shadow-sm" />
            </div>
          </button>
        </section>

        {/* Autonomy */}
        <section>
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">Iris Autonomy</div>
          <div className="space-y-2">
            {[{ v: 'conservative', label: 'Ask me first', desc: 'Iris asks before contacting your care team' },
              { v: 'balanced', label: 'Balanced', desc: 'Iris handles routine, asks for important things' },
              { v: 'autonomous', label: 'Take care of everything', desc: 'Iris acts proactively without asking' }].map(a => (
              <button key={a.v} onClick={() => saveSetting('autonomy_level', a.v)}
                className={cn("w-full flex items-center gap-3 p-3 rounded-xl border-2 transition-all active:scale-[0.98] text-left",
                  settings.autonomy_level === a.v ? "border-primary bg-primary/5" : "border-border")}>
                <Shield className="w-4 h-4 text-muted-foreground shrink-0" />
                <div><div className="text-sm font-medium">{a.label}</div><div className="text-[11px] text-muted-foreground">{a.desc}</div></div>
              </button>
            ))}
          </div>
        </section>

        {/* Sign out */}
        <section>
          <button onClick={signOut} className="w-full flex items-center gap-3 p-3 rounded-xl border-2 border-[#D4776B]/30 text-[#D4776B] transition-all active:scale-[0.98]">
            <Trash2 className="w-4 h-4" />
            <span className="text-sm font-medium">Sign Out</span>
          </button>
        </section>
      </div>
    </div>
  );
}
