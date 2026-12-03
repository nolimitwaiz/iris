'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { providerApi } from '@/lib/api';
import { useToast } from '@/components/ToastProvider';
import { Shield, ShieldAlert, ShieldCheck, ShieldX, Clock, CheckCircle, XCircle, Edit3, AlertTriangle, Activity } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function SentryPage() {
  const router = useRouter();
  const [providerId, setProviderId] = useState('');
  const [status, setStatus] = useState<any>(null);
  const [holds, setHolds] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingHold, setEditingHold] = useState<string | null>(null);
  const [modifiedText, setModifiedText] = useState('');
  const { showToast } = useToast();

  useEffect(() => {
    const id = localStorage.getItem('iris_provider_id');
    if (!id) { router.push('/'); return; }
    setProviderId(id);

    const load = async () => {
      try {
        const [s, q] = await Promise.all([
          providerApi.getSentryStatus(id),
          providerApi.getSentryQueue(id),
        ]);
        setStatus(s);
        setHolds(q.holds || []);
      } catch { /* silent */ }
      setLoading(false);
    };
    load();
  }, [router]);

  const reviewHold = async (holdId: string, action: string, patientId: string) => {
    try {
      await providerApi.reviewSentryHold(
        holdId, action, providerId, patientId,
        action === 'modify' ? modifiedText : undefined
      );
      setHolds(prev => prev.filter(h => h.id !== holdId));
      setEditingHold(null);
      showToast(action === 'approve' ? 'Response approved and sent to patient' : action === 'modify' ? 'Modified response sent to patient' : 'Response rejected', 'success');
    } catch { showToast('Failed to review', 'error'); }
  };

  const toggleSafeMode = async () => {
    try {
      await providerApi.deactivateSafeMode(providerId);
      setStatus((prev: any) => ({ ...prev, active: false }));
      showToast('Safe mode deactivated', 'success');
    } catch { showToast('Failed to deactivate', 'error'); }
  };

  if (loading) return <div className="p-8 text-muted-foreground">Loading Sentry status...</div>;

  return (
    <div className="p-8 max-w-[1400px] mx-auto w-full animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
            <Shield className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Sentry</h1>
            <p className="text-sm text-muted-foreground">Clinical Safety Supervisor</p>
          </div>
        </div>
      </div>

      {/* System Status */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className={cn("glass-card", status?.active ? 'border-[#D4776B]/40 bg-[#D4776B]/10' : 'border-[#5B8A6F]/40 bg-[#5B8A6F]/10')}>
          <CardContent className="p-4 flex items-center gap-3">
            {status?.active ? (
              <ShieldAlert className="w-6 h-6 text-[#D4776B]" />
            ) : (
              <ShieldCheck className="w-6 h-6 text-[#5B8A6F]" />
            )}
            <div>
              <div className="text-sm font-medium">
                {status?.active ? 'SAFE MODE ACTIVE' : 'System Healthy'}
              </div>
              <div className="text-xs text-muted-foreground">
                {status?.active ? status.reason : 'All responses being monitored'}
              </div>
            </div>
            {status?.active && (
              <Button size="sm" variant="outline" className="ml-auto" onClick={toggleSafeMode}>
                Deactivate
              </Button>
            )}
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardContent className="p-5 flex items-center gap-4">
            <AlertTriangle className={cn('w-6 h-6', holds.length > 0 ? 'text-[#D4A76A]' : 'text-muted-foreground')} />
            <div>
              <div className="text-2xl font-bold">{holds.length}</div>
              <div className="text-xs text-muted-foreground">Pending Reviews</div>
            </div>
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardContent className="p-5 flex items-center gap-4">
            <Activity className="w-6 h-6 text-[#6B9BD2]" />
            <div>
              <div className="text-2xl font-bold">Active</div>
              <div className="text-xs text-muted-foreground">4 verification tools running</div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Review Queue */}
      <div>
        <h2 className="text-xl font-bold tracking-tight mb-4">Review Queue</h2>
        {holds.length === 0 ? (
          <Card className="glass-card border-dashed">
            <CardContent className="p-8 text-center">
              <ShieldCheck className="w-8 h-8 text-[#5B8A6F] mx-auto mb-2" />
              <p className="text-muted-foreground">No held responses. All clear.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {holds.map(hold => {
              const issues = hold.sentry_evaluation?.issues || [];
              const metrics = hold.sentry_evaluation?.metrics || {};

              return (
                <Card key={hold.id} className="glass-card border-[#D4A76A]/40 hover:bg-white/40 dark:hover:bg-white/5 transition-all duration-300">
                  <CardContent className="p-5 space-y-4">
                    {/* Patient + Time */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Badge variant="destructive">Held</Badge>
                        <span className="font-medium">{hold.patients?.name || 'Patient'}</span>
                        {hold.correction_attempted && (
                          <Badge variant="outline" className="text-xs">Self-correction attempted</Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(hold.created_at).toLocaleString()}
                      </div>
                    </div>

                    {/* Patient asked */}
                    <div>
                      <div className="text-xs text-muted-foreground mb-1">Patient asked:</div>
                      <div className="text-sm bg-muted rounded-lg p-3">{hold.user_message}</div>
                    </div>

                    {/* Iris wanted to say */}
                    <div>
                      <div className="text-xs text-muted-foreground mb-1">Iris wanted to respond:</div>
                      <div className="text-sm bg-[#D4A76A]/10 border border-[#D4A76A]/30 rounded-lg p-3">{hold.original_response}</div>
                    </div>

                    {/* Clinical reasoning */}
                    {hold.clinical_reasoning && (
                      <div>
                        <div className="text-xs text-muted-foreground mb-1">Iris reasoning:</div>
                        <div className="text-xs bg-muted/50 rounded-lg p-3 italic">{hold.clinical_reasoning}</div>
                      </div>
                    )}

                    {/* Sentry Issues */}
                    {issues.length > 0 && (
                      <div>
                        <div className="text-xs text-muted-foreground mb-1">Sentry flagged:</div>
                        <div className="space-y-1">
                          {issues.map((issue: any, i: number) => (
                            <div key={i} className="flex items-start gap-2 text-sm">
                              <Badge
                                variant={issue.severity === 'critical' ? 'destructive' : 'secondary'}
                                className="text-[10px] flex-shrink-0 mt-0.5"
                              >
                                {issue.severity}
                              </Badge>
                              <span>{issue.description}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Scores */}
                    <div className="flex gap-4 text-xs">
                      {Object.entries(metrics).map(([key, val]) => (
                        <div key={key} className="flex items-center gap-1">
                          <span className="text-muted-foreground">{key.replace(/_/g, ' ')}:</span>
                          <span className={cn('font-medium', (val as number) < 0.5 ? 'text-[#D4776B]' : (val as number) < 0.8 ? 'text-[#D4A76A]' : 'text-[#5B8A6F]')}>
                            {((val as number) * 100).toFixed(0)}%
                          </span>
                        </div>
                      ))}
                    </div>

                    <Separator />

                    {/* Actions */}
                    {editingHold === hold.id ? (
                      <div className="space-y-3">
                        <Textarea
                          value={modifiedText}
                          onChange={e => setModifiedText(e.target.value)}
                          placeholder="Write the corrected response for the patient..."
                          rows={4}
                        />
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => reviewHold(hold.id, 'modify', hold.patient_id)}>
                            Send Modified Response
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditingHold(null)}>Cancel</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <Button size="sm" className="bg-[#5B8A6F] hover:bg-[#4a7a5f]" onClick={() => reviewHold(hold.id, 'approve', hold.patient_id)}>
                          <CheckCircle className="w-3.5 h-3.5 mr-1.5" /> Approve & Send
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => { setEditingHold(hold.id); setModifiedText(hold.original_response); }}>
                          <Edit3 className="w-3.5 h-3.5 mr-1.5" /> Edit & Send
                        </Button>
                        <Button size="sm" variant="ghost" className="text-[#D4776B]" onClick={() => reviewHold(hold.id, 'reject', hold.patient_id)}>
                          <XCircle className="w-3.5 h-3.5 mr-1.5" /> Reject
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
