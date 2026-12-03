'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { patientApi } from '@/lib/api';
import { usePatientData } from '@/hooks/usePatientData';
import { cn } from '@/lib/utils';
import { TrendingUp, TrendingDown, Minus, Check, CalendarDays, Watch } from 'lucide-react';

export default function HealthPage() {
  const router = useRouter();
  const [patientId, setPatientId] = useState<string | null>(null);
  const [healthSummary, setHealthSummary] = useState<any>(null);
  const [medAdherence, setMedAdherence] = useState<any[]>([]);
  const [devices, setDevices] = useState<any[]>([]);

  useEffect(() => {
    const id = localStorage.getItem('iris_patient_id');
    if (!id) { router.push('/'); return; }
    setPatientId(id);

    // Fetch health summary
    fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/health-data/${id}/summary?days=7`)
      .then(r => r.json()).then(setHealthSummary).catch(() => {});

    // Fetch med adherence
    patientApi.getMedAdherenceToday(id).then(d => setMedAdherence(d.adherence || [])).catch(() => {});

    // Fetch devices
    fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/device/${id}/connections`)
      .then(r => r.json()).then(d => setDevices(d.connections || [])).catch(() => {});
  }, [router]);

  const { patient, checkins, appointments } = usePatientData(patientId);

  const lastWeight = checkins[0]?.weight_lbs;
  const prevWeight = checkins[1]?.weight_lbs;
  const weightChange = lastWeight && prevWeight ? lastWeight - prevWeight : null;

  const metrics = healthSummary?.metrics || {};

  return (
    <div className="px-5 pt-[max(20px,env(safe-area-inset-top))] pb-20 space-y-6 animate-in fade-in duration-300">
      <h1 className="text-xl font-bold tracking-tight">Your Health</h1>

      {/* Weight */}
      <section>
        <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Weight</div>
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-bold tabular-nums">{lastWeight || metrics.weight?.latest || '—'}</span>
          <span className="text-sm text-muted-foreground">lbs</span>
          {weightChange !== null && (
            <span className={cn('text-sm font-medium flex items-center gap-0.5',
              weightChange > 0 ? 'text-[#D4776B]' : weightChange < 0 ? 'text-[#5B8A6F]' : 'text-muted-foreground'
            )}>
              {weightChange > 0 ? <TrendingUp className="w-3.5 h-3.5" /> : weightChange < 0 ? <TrendingDown className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
              {weightChange > 0 ? '+' : ''}{weightChange.toFixed(1)}
            </span>
          )}
        </div>
        {metrics.weight?.count > 1 && (
          <div className="text-xs text-muted-foreground mt-1">
            Range: {metrics.weight.min}–{metrics.weight.max} lbs · {metrics.weight.count} readings · trend: {metrics.weight.trend}
          </div>
        )}
      </section>

      {/* Blood Pressure */}
      {metrics.blood_pressure_systolic && (
        <section>
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Blood Pressure</div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums">
              {metrics.blood_pressure_systolic.latest}/{metrics.blood_pressure_diastolic?.latest || '—'}
            </span>
            <span className="text-sm text-muted-foreground">mmHg</span>
          </div>
        </section>
      )}

      {/* Heart Rate */}
      {metrics.heart_rate && (
        <section>
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Heart Rate</div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums">{metrics.heart_rate.latest}</span>
            <span className="text-sm text-muted-foreground">bpm · resting</span>
          </div>
        </section>
      )}

      {/* SpO2 */}
      {metrics.spo2 && (
        <section>
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Oxygen</div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums">{metrics.spo2.latest}</span>
            <span className="text-sm text-muted-foreground">%</span>
          </div>
        </section>
      )}

      {/* NYHA */}
      <section>
        <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Heart Status</div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold">
            {patient?.nyha_class ? `Class ${patient.nyha_class}` : 'Not assessed'}
          </span>
          <span className="text-sm text-muted-foreground">NYHA</span>
        </div>
      </section>

      {/* Medications */}
      {((patient?.medications?.length ?? 0) > 0 || medAdherence.length > 0) && (
        <section>
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Medications</div>
          <div className="space-y-2">
            {(medAdherence.length > 0 ? medAdherence : (patient?.medications || []).map((m: string) => ({ medication_name: m, taken: false }))).map((med: any, i: number) => (
              <button key={i}
                onClick={() => {
                  if (patientId) {
                    patientApi.toggleMedAdherence(patientId, med.medication_name, !med.taken);
                    setMedAdherence(prev => prev.map(m => m.medication_name === med.medication_name ? { ...m, taken: !m.taken } : m));
                  }
                }}
                className={cn(
                  'w-full flex items-center gap-3 p-3 rounded-xl transition-all active:scale-[0.98]',
                  med.taken ? 'bg-[#5B8A6F]/8' : 'bg-muted/30'
                )}>
                <div className={cn(
                  'w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all',
                  med.taken ? 'bg-[#5B8A6F] border-[#5B8A6F]' : 'border-border'
                )}>
                  {med.taken && <Check className="w-3 h-3 text-white" />}
                </div>
                <span className={cn('text-sm', med.taken && 'line-through text-muted-foreground')}>
                  {med.medication_name}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Appointments */}
      <section>
        <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Appointments</div>
        {appointments.length > 0 ? (
          <div className="flex items-center gap-3 p-3 rounded-xl bg-muted/30">
            <CalendarDays className="w-5 h-5 text-[#D4A76A]" />
            <div>
              <div className="text-sm font-medium">{appointments[0].provider_name || 'Doctor'}</div>
              <div className="text-xs text-muted-foreground">
                {new Date(appointments[0].scheduled_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} at{' '}
                {new Date(appointments[0].scheduled_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No upcoming appointments. Ask Iris to schedule one.</p>
        )}
      </section>

      {/* Devices */}
      <section>
        <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Connected Devices</div>
        {devices.length > 0 ? (
          devices.map((d: any, i: number) => (
            <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-muted/30">
              <Watch className="w-5 h-5 text-[#6B9BD2]" />
              <div>
                <div className="text-sm font-medium">{d.device_type}</div>
                <div className="text-xs text-muted-foreground">Connected {new Date(d.connected_at).toLocaleDateString()}</div>
              </div>
            </div>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">No devices connected yet.</p>
        )}
      </section>
    </div>
  );
}
