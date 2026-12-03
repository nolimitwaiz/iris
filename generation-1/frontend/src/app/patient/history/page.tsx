'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { usePatientData } from '@/hooks/usePatientData';
import { Scale, Pill, Heart } from 'lucide-react';

export default function HistoryPage() {
  const router = useRouter();
  const [patientId, setPatientId] = useState<string | null>(null);

  useEffect(() => {
    const id = localStorage.getItem('iris_patient_id');
    if (!id) { router.push('/'); return; }
    setPatientId(id);
  }, [router]);

  const { checkins, patient, loading } = usePatientData(patientId);

  if (loading) return <div className="p-6 text-muted-foreground">Loading...</div>;

  return (
    <div className="max-w-4xl mx-auto px-4 pt-10 pb-12 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <h1 className="text-3xl font-bold tracking-tight">Health History</h1>

      {/* Patient Info */}
      {patient && (
        <Card className="glass-card">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Heart Failure Type</span>
              <span className="font-medium">{patient.hf_type || 'Not specified'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Ejection Fraction</span>
              <span className="font-medium">{patient.ejection_fraction ? `${patient.ejection_fraction}%` : 'Unknown'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">NYHA Class</span>
              <Badge variant="secondary">Class {patient.nyha_class || '?'}</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Provider</span>
              <span className="font-medium">{patient.provider_name || 'Not assigned'}</span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Check-in History */}
      <h2 className="text-lg font-semibold pt-2">Recent Check-ins</h2>
      {checkins.length === 0 ? (
        <p className="text-sm text-muted-foreground">No check-ins yet.</p>
      ) : (
        <div className="space-y-3">
          {checkins.map(ci => (
            <Card key={ci.id} className="glass-card hover:bg-white/40 dark:hover:bg-white/5 transition-colors">
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-muted-foreground">
                    {new Date(ci.created_at).toLocaleDateString('en-US', {
                      weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
                    })}
                  </span>
                  {ci.mood && (
                    <Badge variant="secondary" className="text-xs">{ci.mood}</Badge>
                  )}
                </div>
                <div className="flex items-center gap-4 text-sm">
                  {ci.weight_lbs && (
                    <div className="flex items-center gap-1.5">
                      <Scale className="w-3.5 h-3.5 text-muted-foreground" />
                      <span className="font-medium">{ci.weight_lbs} lbs</span>
                    </div>
                  )}
                  {ci.medications_taken !== null && (
                    <div className="flex items-center gap-1.5">
                      <Pill className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{ci.medications_taken ? 'Meds taken' : 'Missed meds'}</span>
                    </div>
                  )}
                  {ci.symptoms && (
                    <div className="flex items-center gap-1.5">
                      <Heart className="w-3.5 h-3.5 text-muted-foreground" />
                      <span className="truncate">{ci.symptoms}</span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <div className="h-4" />
    </div>
  );
}
