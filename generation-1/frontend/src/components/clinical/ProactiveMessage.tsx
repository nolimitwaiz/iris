'use client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Bell, AlertTriangle, MessageCircle, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ProactiveEvent } from '@/lib/types';

interface Props {
  event: ProactiveEvent;
  onAcknowledge: () => void;
  onRespond?: () => void;
}

const PRIORITY_STYLES: Record<string, { border: string; icon: typeof Bell; iconColor: string }> = {
  urgent: { border: 'border-[#D4776B] bg-[#D4776B]/5', icon: AlertTriangle, iconColor: 'text-[#D4776B]' },
  high: { border: 'border-[#D4A76A] bg-[#D4A76A]/5', icon: AlertTriangle, iconColor: 'text-[#D4A76A]' },
  normal: { border: 'border-[#6B9BD2] bg-[#6B9BD2]/5', icon: Bell, iconColor: 'text-[#6B9BD2]' },
  low: { border: 'border-[#5B8A6F] bg-[#5B8A6F]/5', icon: MessageCircle, iconColor: 'text-[#5B8A6F]' },
};

export function ProactiveMessage({ event, onAcknowledge, onRespond }: Props) {
  const style = PRIORITY_STYLES[event.priority] || PRIORITY_STYLES.normal;
  const Icon = style.icon;

  return (
    <Card className={cn('border-2 transition-all', style.border)}>
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <div className="mt-0.5">
            <Icon className={cn('w-5 h-5', style.iconColor)} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm leading-relaxed">{event.message_for_patient}</p>
            <div className="flex gap-2 mt-3">
              {onRespond && (
                <Button size="sm" onClick={onRespond}>Respond</Button>
              )}
              <Button size="sm" variant="ghost" onClick={onAcknowledge}>
                <X className="w-4 h-4 mr-1" /> Dismiss
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
