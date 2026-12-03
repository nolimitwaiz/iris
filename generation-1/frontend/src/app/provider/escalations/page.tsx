'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { providerApi } from '@/lib/api';
import { useToast } from '@/components/ToastProvider';
import { AlertTriangle, Clock, ChevronRight, CheckCircle } from 'lucide-react';

function timeAgo(date: string): string {
  const diff = Date.now() - new Date(date).getTime();
  const hours = Math.floor(diff / (1000 * 60 * 60));
  if (hours < 1) return 'just now';
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function EscalationsPage() {
  const router = useRouter();
  const [escalations, setEscalations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [providerId, setProviderId] = useState('');
  const { showToast } = useToast();

  useEffect(() => {
    const id = localStorage.getItem('iris_provider_id');
    if (!id) { router.push('/'); return; }
    setProviderId(id);

    providerApi.getEscalations(id).then(data => {
      setEscalations(data.escalations || []);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [router]);

  if (loading) return <div className="p-8 text-muted-foreground">Loading...</div>;

  const active = escalations.filter(e => !e.resolved);

  return (
    <div className="p-8 max-w-[1400px] mx-auto w-full animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-8">
      <h1 className="text-3xl font-bold tracking-tight mb-6">Escalation Queue</h1>

      {active.length === 0 ? (
        <Card className="glass-card border-dashed">
          <CardContent className="p-12 text-center flex flex-col items-center justify-center">
            <CheckCircle className="w-12 h-12 text-[#5B8A6F] mb-4 opacity-70" />
            <h3 className="text-xl font-semibold mb-2">No Active Escalations</h3>
            <p className="text-muted-foreground">All patients are currently stable.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {active.map(esc => (
            <Card key={esc.id} className="glass-card hover:bg-white/40 dark:hover:bg-white/5 transition-all duration-300">
              <CardContent className="p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <AlertTriangle className={`w-4 h-4 ${esc.urgency === 'urgent' ? 'text-[#D4776B]' : 'text-[#D4A76A]'}`} />
                      <span className="font-semibold">{esc.patients?.name || 'Patient'}</span>
                      <Badge variant={esc.urgency === 'urgent' ? 'destructive' : 'secondary'}>
                        {esc.urgency}
                      </Badge>
                      {esc.source === 'proactive_engine' && (
                        <Badge variant="outline" className="text-xs">Auto-detected</Badge>
                      )}
                    </div>
                    <p className="text-sm">{esc.reason}</p>
                    <p className="text-sm text-muted-foreground mt-1">{esc.recommended_action}</p>
                    <div className="flex items-center gap-1 mt-2 text-xs text-muted-foreground">
                      <Clock className="w-3 h-3" />
                      {timeAgo(esc.created_at)}
                      {esc.patients?.nyha_class && (
                        <span className="ml-2">NYHA Class {esc.patients.nyha_class}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Link href={`/provider/patient/${esc.patient_id}`}>
                      <Button variant="outline" size="sm" className="w-full">
                        View <ChevronRight className="w-3 h-3 ml-1" />
                      </Button>
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-[#5B8A6F]"
                      onClick={async () => {
                        try {
                          await providerApi.resolveEscalation(esc.id, 'Reviewed and acknowledged', providerId);
                          setEscalations(prev => prev.filter(e => e.id !== esc.id));
                          showToast('Escalation resolved', 'success');
                        } catch { showToast('Failed to resolve', 'error'); }
                      }}
                    >
                      <CheckCircle className="w-3 h-3 mr-1" /> Resolve
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
