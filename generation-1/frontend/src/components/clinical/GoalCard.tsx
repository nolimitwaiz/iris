'use client';
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { patientApi } from '@/lib/api';
import { Target } from 'lucide-react';

interface Props {
  patientId: string | null;
}

export function GoalCard({ patientId }: Props) {
  const [goals, setGoals] = useState<any[]>([]);

  useEffect(() => {
    if (!patientId) return;
    // Goals are fetched through chat tool results — for now show from proactive events
    patientApi.getHistory(patientId, 30).then(data => {
      // Goals would come from a dedicated endpoint if available
    }).catch(() => {});
  }, [patientId]);

  if (goals.length === 0) return null;

  return (
    <Card className="glass-card">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Target className="w-4 h-4 text-primary" />
          Your Goals
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {goals.map((goal: any, i: number) => (
          <div key={i} className="space-y-1">
            <div className="flex justify-between text-sm">
              <span className="font-medium">{goal.description}</span>
              <span className="text-muted-foreground text-xs">{goal.status}</span>
            </div>
            <div className="w-full bg-muted rounded-full h-2">
              <div
                className="bg-primary rounded-full h-2 transition-all"
                style={{ width: `${Math.min(100, (goal.progress || 0))}%` }}
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
