'use client';
import { useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { WeightTrendChart } from '@/components/clinical/WeightTrendChart';
import { NyhaIndicator } from '@/components/clinical/NyhaIndicator';
import { providerApi } from '@/lib/api';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ToastProvider';
import { cn } from '@/lib/utils';
import { Send, Loader2, ArrowLeft, FileText, AlertTriangle, Activity, MessageCircle, Settings } from 'lucide-react';

export default function PatientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: patientId } = use(params);
  const router = useRouter();
  const [providerId, setProviderId] = useState('');
  const [timeline, setTimeline] = useState<any>(null);
  const [insights, setInsights] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [relayMessage, setRelayMessage] = useState('');
  const [relaying, setRelaying] = useState(false);
  const [relaySent, setRelaySent] = useState(false);
  const [summaryText, setSummaryText] = useState('');
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [dailyLimit, setDailyLimit] = useState(2.0);
  const [weeklyLimit, setWeeklyLimit] = useState(5.0);
  const [savingThresholds, setSavingThresholds] = useState(false);
  const [reasoningLogs, setReasoningLogs] = useState<any[]>([]);
  const { showToast } = useToast();

  useEffect(() => {
    const pid = localStorage.getItem('iris_provider_id');
    if (!pid) { router.push('/'); return; }
    setProviderId(pid);

    const load = async () => {
      try {
        const [tl, ins, rl] = await Promise.all([
          providerApi.getPatientTimeline(patientId, pid),
          providerApi.getInsights(patientId, pid).catch(() => ({ insights: [] })),
          providerApi.getReasoningTrail(patientId, pid).catch(() => ({ reasoning: [] })),
        ]);
        setTimeline(tl);
        setInsights(ins.insights || []);
        setReasoningLogs(rl.reasoning || []);
      } catch { /* silent */ }
      setLoading(false);
    };
    load();
  }, [patientId, router]);

  const sendRelay = async () => {
    if (!relayMessage.trim() || relaying) return;
    setRelaying(true);
    try {
      await providerApi.relay(patientId, relayMessage, providerId);
      setRelaySent(true);
      setRelayMessage('');
      setTimeout(() => setRelaySent(false), 3000);
    } catch { /* silent */ }
    setRelaying(false);
  };

  const generateSummary = async () => {
    setGeneratingSummary(true);
    try {
      const data = await providerApi.getSummary(patientId, providerId);
      setSummaryText(data.summary);
    } catch { /* silent */ }
    setGeneratingSummary(false);
  };

  if (loading) return <div className="p-8 text-muted-foreground">Loading...</div>;
  if (!timeline) return <div className="p-8 text-muted-foreground">Patient not found</div>;

  const { patient, checkins, escalations } = timeline;

  return (
    <div className="p-8 max-w-[1400px] mx-auto w-full animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-8">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <Button variant="ghost" size="icon" onClick={() => router.push('/provider')}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold">{patient.name || 'Patient'}</h1>
          <div className="flex items-center gap-3 mt-1 text-sm text-muted-foreground">
            <span>{patient.hf_type || 'HF type unknown'}</span>
            <span>EF {patient.ejection_fraction || '?'}%</span>
            <Badge variant="secondary">NYHA {patient.nyha_class || '?'}</Badge>
          </div>
        </div>
        <Button onClick={generateSummary} disabled={generatingSummary} variant="outline">
          {generatingSummary ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <FileText className="w-4 h-4 mr-2" />}
          Generate Summary
        </Button>
      </div>

      {/* Summary */}
      {summaryText && (
        <Card className="glass-card mb-6 border-[#6B9BD2]/30 bg-[#6B9BD2]/5">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#6B9BD2]" />
              Clinical Summary
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap">{summaryText}</p>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="checkins">Check-ins</TabsTrigger>
          <TabsTrigger value="insights">Insights</TabsTrigger>
          <TabsTrigger value="reasoning">Reasoning</TabsTrigger>
          <TabsTrigger value="relay">Send Message</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card className="glass-card">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Weight Trend</CardTitle>
              </CardHeader>
              <CardContent className="px-2 pb-3">
                <WeightTrendChart checkins={checkins || []} />
              </CardContent>
            </Card>
            <Card className="glass-card">
              <CardContent className="p-4 space-y-3">
                <NyhaIndicator nyhaClass={patient.nyha_class} />
                <Separator />
                <div>
                  <div className="text-sm text-muted-foreground">Medications</div>
                  <ul className="mt-1 space-y-1">
                    {(patient.medications || []).map((med: string, i: number) => (
                      <li key={i} className="text-sm">{med}</li>
                    ))}
                    {(!patient.medications || patient.medications.length === 0) && (
                      <li className="text-sm text-muted-foreground">None on file</li>
                    )}
                  </ul>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Active Escalations */}
          {escalations?.filter((e: any) => !e.resolved).length > 0 && (
            <Card className="glass-card border-[#D4776B]/40 bg-[#D4776B]/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#D4776B]" />
                  Active Escalations
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {escalations.filter((e: any) => !e.resolved).map((esc: any) => (
                  <div key={esc.id} className="text-sm py-2 border-b border-border/50 last:border-0">
                    <div className="font-medium">{esc.reason}</div>
                    <div className="text-muted-foreground">{esc.recommended_action}</div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Alert Thresholds */}
          <Card className="glass-card">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Settings className="w-4 h-4" />
                Alert Thresholds
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-3">
                <label className="text-sm text-muted-foreground w-48">Daily weight gain (lbs):</label>
                <Input
                  type="number"
                  step="0.5"
                  value={dailyLimit}
                  onChange={e => setDailyLimit(parseFloat(e.target.value) || 2)}
                  className="w-24 h-9"
                />
              </div>
              <div className="flex items-center gap-3">
                <label className="text-sm text-muted-foreground w-48">Weekly weight gain (lbs):</label>
                <Input
                  type="number"
                  step="0.5"
                  value={weeklyLimit}
                  onChange={e => setWeeklyLimit(parseFloat(e.target.value) || 5)}
                  className="w-24 h-9"
                />
              </div>
              <Button
                size="sm"
                disabled={savingThresholds}
                onClick={async () => {
                  setSavingThresholds(true);
                  try {
                    await providerApi.setThresholds(patientId, {
                      weight_gain_daily_lbs: dailyLimit,
                      weight_gain_weekly_lbs: weeklyLimit,
                    }, providerId);
                    showToast('Thresholds updated', 'success');
                  } catch { showToast('Failed to save thresholds', 'error'); }
                  setSavingThresholds(false);
                }}
              >
                {savingThresholds ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Save Thresholds
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="checkins">
          <Card className="glass-card">
            <CardContent className="p-6">
              {(!checkins || checkins.length === 0) ? (
                <p className="text-muted-foreground text-sm">No check-ins recorded</p>
              ) : (
                <div className="space-y-3">
                  {checkins.map((ci: any) => (
                    <div key={ci.id} className="flex items-center gap-4 py-2 border-b border-border/50 last:border-0 text-sm">
                      <span className="text-muted-foreground w-32 flex-shrink-0">
                        {new Date(ci.created_at).toLocaleDateString('en-US', {
                          month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
                        })}
                      </span>
                      {ci.weight_lbs && <span className="font-medium">{ci.weight_lbs} lbs</span>}
                      {ci.mood && <Badge variant="secondary">{ci.mood}</Badge>}
                      {ci.symptoms && <span className="text-muted-foreground truncate">{ci.symptoms}</span>}
                      {ci.medications_taken === false && (
                        <Badge variant="destructive" className="text-xs">Missed meds</Badge>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="insights">
          <Card className="glass-card">
            <CardContent className="p-6">
              {insights.length === 0 ? (
                <p className="text-muted-foreground text-sm">No clinical insights yet. Insights are generated weekly.</p>
              ) : (
                <div className="space-y-4">
                  {insights.map((ins: any) => (
                    <div key={ins.id} className="py-3 border-b border-border/50 last:border-0">
                      <div className="flex items-center gap-2 mb-1">
                        <Activity className="w-4 h-4 text-primary" />
                        <Badge variant={ins.severity === 'urgent' ? 'destructive' : ins.severity === 'concerning' ? 'secondary' : 'outline'}>
                          {ins.severity}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {new Date(ins.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-sm">{ins.summary}</p>
                      {ins.supporting_data?.concerns?.length > 0 && (
                        <ul className="mt-2 text-xs text-muted-foreground space-y-1">
                          {ins.supporting_data.concerns.map((c: string, i: number) => (
                            <li key={i}>- {c}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="relay" className="max-w-3xl">
          <Card className="glass-card">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <MessageCircle className="w-4 h-4" />
                Send Clinical Instruction
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Write in clinical language. Iris will translate it into warm, patient-friendly language.
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                value={relayMessage}
                onChange={e => setRelayMessage(e.target.value)}
                placeholder="e.g., Increase furosemide to 40mg BID. Monitor weight daily. Report if SOB worsens."
                rows={4}
              />
              <div className="flex items-center gap-3">
                <Button onClick={sendRelay} disabled={relaying || !relayMessage.trim()}>
                  {relaying ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Send className="w-4 h-4 mr-2" />}
                  Send to Patient
                </Button>
                {relaySent && (
                  <span className="text-sm text-[#5B8A6F] font-medium">Sent and translated!</span>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="reasoning">
          <Card className="glass-card">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Activity className="w-4 h-4" />
                Clinical Reasoning Trail
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Iris's internal reasoning and Sentry's safety evaluation for each clinical response.
              </p>
            </CardHeader>
            <CardContent>
              {reasoningLogs.length === 0 ? (
                <p className="text-muted-foreground text-sm">No reasoning logs yet. Reasoning is captured for clinical conversations.</p>
              ) : (
                <div className="space-y-4">
                  {reasoningLogs.map((log: any) => {
                    const metrics = log.sentry_evaluation?.metrics || {};
                    const verdict = log.sentry_evaluation?.verdict;
                    return (
                      <div key={log.id} className="py-3 border-b border-border/50 last:border-0 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-muted-foreground">
                            {new Date(log.created_at).toLocaleString()}
                          </span>
                          <div className="flex items-center gap-2">
                            {log.self_corrected && (
                              <Badge variant="outline" className="text-xs text-[#D4A76A]">Self-corrected</Badge>
                            )}
                            {verdict && (
                              <Badge variant={verdict === 'approved' ? 'secondary' : verdict === 'held' ? 'destructive' : 'outline'} className="text-xs">
                                Sentry: {verdict}
                              </Badge>
                            )}
                          </div>
                        </div>

                        <div className="text-sm">
                          <span className="text-muted-foreground">Patient: </span>
                          <span className="font-medium">"{log.user_message}"</span>
                        </div>

                        {log.reasoning && (
                          <div className="bg-muted/50 rounded-lg p-3 text-xs">
                            <div className="text-muted-foreground mb-1 font-medium">Iris reasoning:</div>
                            <div className="italic whitespace-pre-wrap">{log.reasoning}</div>
                          </div>
                        )}

                        <div className="text-sm">
                          <span className="text-muted-foreground">Response: </span>
                          {log.response?.substring(0, 200)}{log.response?.length > 200 ? '...' : ''}
                        </div>

                        {Object.keys(metrics).length > 0 && (
                          <div className="flex flex-wrap gap-3 text-xs">
                            {Object.entries(metrics).map(([key, val]) => (
                              <div key={key} className="flex items-center gap-1">
                                <div className={cn(
                                  'w-1.5 h-1.5 rounded-full',
                                  (val as number) >= 0.8 ? 'bg-[#5B8A6F]' : (val as number) >= 0.5 ? 'bg-[#D4A76A]' : 'bg-[#D4776B]'
                                )} />
                                <span className="text-muted-foreground">{key.replace(/_/g, ' ')}</span>
                                <span className="font-medium">{((val as number) * 100).toFixed(0)}%</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {log.tools_used?.length > 0 && (
                          <div className="text-xs text-muted-foreground">
                            Tools: {log.tools_used.join(', ')}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
