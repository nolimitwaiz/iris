'use client';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { TrendingUp, TrendingDown, Minus, Heart, Phone, MapPin, Scale, Activity, Utensils, Dumbbell, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  tool: string;
  data: any;
}

export function ToolResultCard({ tool, data }: Props) {
  switch (tool) {
    case 'check_weight_trend': return <WeightCard data={data} />;
    case 'assess_nyha_class': return <NyhaCard data={data} />;
    case 'find_providers': return <ProviderResults data={data} />;
    case 'find_affordable_care': return <AffordableCareResults data={data} />;
    case 'get_dietary_guidance': return <DietaryCard data={data} />;
    case 'get_exercise_guidance': return <ExerciseCard data={data} />;
    case 'escalate_to_provider': return <EscalationCard data={data} />;
    default: return null;
  }
}

function WeightCard({ data }: { data: any }) {
  if (!data) return null;
  const trend = data.trend || 'stable';
  const change = data.change_lbs || 0;
  return (
    <Card className="mb-2 border-border/50">
      <CardContent className="p-3 flex items-center gap-3">
        <Scale className="w-5 h-5 text-primary flex-shrink-0" />
        <div className="flex-1">
          <div className="text-sm font-medium">{data.current_weight || '—'} lbs</div>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            {change > 0 ? <TrendingUp className="w-3 h-3 text-[#D4776B]" /> :
             change < 0 ? <TrendingDown className="w-3 h-3 text-[#5B8A6F]" /> :
             <Minus className="w-3 h-3" />}
            <span className={cn(change > 2 ? 'text-[#D4776B]' : change < 0 ? 'text-[#5B8A6F]' : '')}>
              {change > 0 ? '+' : ''}{change?.toFixed?.(1) || '0'} lbs {trend}
            </span>
          </div>
        </div>
        {data.alert && <Badge variant="destructive" className="text-xs">{data.alert}</Badge>}
      </CardContent>
    </Card>
  );
}

function NyhaCard({ data }: { data: any }) {
  if (!data) return null;
  const nyha = data.nyha_class || data.class;
  const colors: Record<number, string> = { 1: 'text-[#5B8A6F]', 2: 'text-[#D4A76A]', 3: 'text-[#E8783A]', 4: 'text-[#D4776B]' };
  const descriptions: Record<number, string> = {
    1: 'No symptoms with ordinary activity',
    2: 'Mild symptoms with ordinary activity',
    3: 'Symptoms with minimal activity',
    4: 'Symptoms at rest',
  };
  return (
    <Card className="mb-2 border-border/50">
      <CardContent className="p-3 flex items-center gap-3">
        <Activity className={cn('w-5 h-5 flex-shrink-0', colors[nyha] || 'text-muted-foreground')} />
        <div>
          <div className={cn('text-sm font-bold', colors[nyha])}>NYHA Class {nyha || '?'}</div>
          <div className="text-xs text-muted-foreground">{descriptions[nyha] || ''}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function ProviderResults({ data }: { data: any }) {
  const providers = data?.providers || [];
  if (!providers.length) return null;
  return (
    <div className="space-y-2 mb-2">
      {providers.slice(0, 3).map((p: any, i: number) => (
        <Card key={i} className="border-border/50">
          <CardContent className="p-3">
            <div className="font-medium text-sm">{p.name}</div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground mt-1">
              {p.address && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{p.address}</span>}
              {p.phone && <span className="flex items-center gap-1"><Phone className="w-3 h-3" />{p.phone}</span>}
            </div>
            {p.distance_miles && <div className="text-xs text-muted-foreground mt-0.5">{p.distance_miles} miles away</div>}
            {p.rating && <div className="text-xs mt-0.5">{p.rating} stars</div>}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function AffordableCareResults({ data }: { data: any }) {
  const programs = data?.assistance_programs || [];
  if (!programs.length) return null;
  return (
    <div className="space-y-2 mb-2">
      {programs.slice(0, 4).map((p: any, i: number) => (
        <Card key={i} className="border-border/50 bg-[#5B8A6F]/5">
          <CardContent className="p-3">
            <div className="font-medium text-sm">{p.name}</div>
            <div className="text-xs text-muted-foreground mt-1">{p.description?.slice(0, 100)}</div>
            {p.phone && <div className="text-xs mt-1 flex items-center gap-1"><Phone className="w-3 h-3" />{p.phone}</div>}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function DietaryCard({ data }: { data: any }) {
  if (!data) return null;
  return (
    <Card className="mb-2 border-border/50">
      <CardContent className="p-3">
        <div className="flex items-center gap-2 mb-2">
          <Utensils className="w-4 h-4 text-primary" />
          <span className="text-sm font-medium">Dietary Guidance</span>
        </div>
        {data.daily_sodium_limit_mg && <div className="text-xs text-muted-foreground">Sodium limit: {data.daily_sodium_limit_mg}mg/day</div>}
        {data.foods_to_limit?.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1">
            {data.foods_to_limit.slice(0, 5).map((f: string, i: number) => (
              <Badge key={i} variant="secondary" className="text-[10px]">{f}</Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ExerciseCard({ data }: { data: any }) {
  if (!data) return null;
  return (
    <Card className="mb-2 border-border/50">
      <CardContent className="p-3">
        <div className="flex items-center gap-2 mb-2">
          <Dumbbell className="w-4 h-4 text-primary" />
          <span className="text-sm font-medium">Exercise: {data.exercise_level || 'Moderate'}</span>
        </div>
        <div className="text-xs text-muted-foreground">{data.guidance}</div>
        {data.recommended_activities?.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1">
            {data.recommended_activities.slice(0, 4).map((a: string, i: number) => (
              <Badge key={i} variant="secondary" className="text-[10px]">{a}</Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function EscalationCard({ data }: { data: any }) {
  return (
    <Card className="mb-2 border-[#D4A76A] bg-[#D4A76A]/10">
      <CardContent className="p-3 flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-[#D4A76A]" />
        <span className="text-sm">Your care team has been notified{data?.reason ? ` about ${data.reason}` : ''}.</span>
      </CardContent>
    </Card>
  );
}
