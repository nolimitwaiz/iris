'use client';
import { Card, CardContent } from '@/components/ui/card';
import { Activity, Heart, Droplets } from 'lucide-react';
import type { CheckIn } from '@/lib/types';

interface Props {
  checkins: CheckIn[];
  nyhaClass: number | null;
}

export function MetricsSummary({ checkins, nyhaClass }: Props) {
  const latestWeight = checkins.find(c => c.weight_lbs)?.weight_lbs;
  const latestMood = checkins.find(c => c.mood)?.mood;
  const medsTakenToday = checkins.length > 0 ? checkins[0]?.medications_taken : null;

  return (
    <div className="grid grid-cols-3 gap-3">
      <Card className="glass-card">
        <CardContent className="p-3 text-center">
          <Droplets className="w-4 h-4 text-[#6B9BD2] mx-auto mb-1" />
          <div className="text-lg font-bold">{latestWeight || '--'}</div>
          <div className="text-[10px] text-muted-foreground uppercase">Weight (lbs)</div>
        </CardContent>
      </Card>

      <Card className="glass-card">
        <CardContent className="p-3 text-center">
          <Heart className="w-4 h-4 text-[#D4776B] mx-auto mb-1" />
          <div className="text-lg font-bold">Class {nyhaClass || '?'}</div>
          <div className="text-[10px] text-muted-foreground uppercase">NYHA</div>
        </CardContent>
      </Card>

      <Card className="glass-card">
        <CardContent className="p-3 text-center">
          <Activity className="w-4 h-4 text-[#5B8A6F] mx-auto mb-1" />
          <div className="text-lg font-bold">{latestMood || '--'}</div>
          <div className="text-[10px] text-muted-foreground uppercase">Mood</div>
        </CardContent>
      </Card>
    </div>
  );
}
