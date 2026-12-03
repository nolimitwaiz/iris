'use client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { patientApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  Pill, AlertTriangle, Calendar, MessageCircle, Scale,
  ClipboardCheck, TrendingUp, X, Check, Phone, ArrowRight,
  Heart, Bell
} from 'lucide-react';
import type { ProactiveEvent } from '@/lib/types';
import Link from 'next/link';

interface Props {
  event: ProactiveEvent;
  patientId: string | null;
  onAcknowledge: () => void;
}

export function NotificationCard({ event, patientId, onAcknowledge }: Props) {
  const type = event.event_type;

  // Medication reminder
  if (type === 'med_reminder') {
    return (
      <Card className="glass-card border-[#6B9BD2]/30 bg-[#6B9BD2]/5 animate-in slide-in-from-top-2">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-[#6B9BD2]/20 flex items-center justify-center flex-shrink-0">
              <Pill className="w-5 h-5 text-[#6B9BD2]" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium">Medication Reminder</div>
              <p className="text-sm text-muted-foreground mt-1">{event.message_for_patient}</p>
              <div className="flex gap-2 mt-3">
                <Button
                  size="sm"
                  className="bg-[#5B8A6F] hover:bg-[#4a7a5f] text-white"
                  onClick={async () => {
                    // Extract medication name from trigger_reason
                    const medMatch = event.trigger_reason?.match(/schedule:\s*(.+?)\s*at/i);
                    const medName = medMatch?.[1] || '';
                    if (patientId && medName) {
                      await patientApi.toggleMedAdherence(patientId, medName, true).catch(() => {});
                    }
                    onAcknowledge();
                  }}
                >
                  <Check className="w-3.5 h-3.5 mr-1" /> Taken
                </Button>
                <Button size="sm" variant="ghost" onClick={onAcknowledge}>
                  <X className="w-3.5 h-3.5 mr-1" /> Dismiss
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Refill alert
  if (type === 'refill_alert') {
    const isUrgent = event.priority === 'urgent';
    return (
      <Card className={cn('glass-card animate-in slide-in-from-top-2', isUrgent ? 'border-[#D4776B]/40 bg-[#D4776B]/5' : 'border-[#D4A76A]/30 bg-[#D4A76A]/5')}>
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className={cn('w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0', isUrgent ? 'bg-[#D4776B]/20' : 'bg-[#D4A76A]/20')}>
              <Pill className={cn('w-5 h-5', isUrgent ? 'text-[#D4776B]' : 'text-[#D4A76A]')} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">Refill {isUrgent ? 'Needed Now' : 'Coming Up'}</span>
                {isUrgent && <Badge variant="destructive" className="text-[10px]">Urgent</Badge>}
              </div>
              <p className="text-sm text-muted-foreground mt-1">{event.message_for_patient}</p>
              <div className="flex gap-2 mt-3">
                <Button size="sm" variant="outline" onClick={onAcknowledge}>
                  <Phone className="w-3.5 h-3.5 mr-1" /> Call Pharmacy
                </Button>
                <Button size="sm" variant="ghost" onClick={onAcknowledge}>Dismiss</Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Weight alert
  if (type === 'weight_alert') {
    return (
      <Card className="glass-card border-[#D4776B]/40 bg-[#D4776B]/5 animate-in slide-in-from-top-2">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-[#D4776B]/20 flex items-center justify-center flex-shrink-0">
              <Scale className="w-5 h-5 text-[#D4776B]" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">Weight Alert</span>
                <Badge variant="destructive" className="text-[10px]">Attention</Badge>
              </div>
              <p className="text-sm text-muted-foreground mt-1">{event.message_for_patient}</p>
              <Button size="sm" variant="ghost" className="mt-2" onClick={onAcknowledge}>
                <X className="w-3.5 h-3.5 mr-1" /> Acknowledged
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Appointment reminder
  if (type === 'appointment_reminder' || type === 'pre_visit_summary') {
    return (
      <Card className="glass-card border-[#6B9BD2]/30 bg-[#6B9BD2]/5 animate-in slide-in-from-top-2">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-[#6B9BD2]/20 flex items-center justify-center flex-shrink-0">
              <Calendar className="w-5 h-5 text-[#6B9BD2]" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium">Appointment Reminder</div>
              <p className="text-sm text-muted-foreground mt-1">{event.message_for_patient}</p>
              <Button size="sm" variant="ghost" className="mt-2" onClick={onAcknowledge}>Got it</Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Provider message
  if (type === 'provider_instruction_delivery' || type === 'sentry_reviewed_response') {
    return (
      <Card className="glass-card border-primary/30 bg-primary/5 animate-in slide-in-from-top-2">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
              <MessageCircle className="w-5 h-5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium">Message from Your Care Team</div>
              <p className="text-sm mt-1">{event.message_for_patient}</p>
              <Button size="sm" variant="ghost" className="mt-2" onClick={onAcknowledge}>
                <Check className="w-3.5 h-3.5 mr-1" /> Read
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Check-in reminder
  if (type === 'check_in_reminder') {
    return (
      <Card className="glass-card border-[#D4A76A]/30 bg-[#D4A76A]/5 animate-in slide-in-from-top-2">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-[#D4A76A]/20 flex items-center justify-center flex-shrink-0">
              <ClipboardCheck className="w-5 h-5 text-[#D4A76A]" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium">Daily Check-in</div>
              <p className="text-sm text-muted-foreground mt-1">{event.message_for_patient}</p>
              <div className="flex gap-2 mt-3">
                <Link href="/patient/checkin">
                  <Button size="sm">
                    <ArrowRight className="w-3.5 h-3.5 mr-1" /> Check In Now
                  </Button>
                </Link>
                <Button size="sm" variant="ghost" onClick={onAcknowledge}>Later</Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Weekly digest
  if (type === 'weekly_digest') {
    return (
      <Card className="glass-card border-[#5B8A6F]/30 bg-[#5B8A6F]/5 animate-in slide-in-from-top-2">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-[#5B8A6F]/20 flex items-center justify-center flex-shrink-0">
              <TrendingUp className="w-5 h-5 text-[#5B8A6F]" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium">Your Weekly Report</div>
              <p className="text-sm text-muted-foreground mt-1">{event.message_for_patient}</p>
              <Button size="sm" variant="ghost" className="mt-2" onClick={onAcknowledge}>Dismiss</Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Symptom trend alert
  if (type === 'symptom_trend_alert') {
    return (
      <Card className="glass-card border-[#D4A76A]/40 bg-[#D4A76A]/5 animate-in slide-in-from-top-2">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-[#D4A76A]/20 flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-5 h-5 text-[#D4A76A]" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium">Symptom Trend</div>
              <p className="text-sm text-muted-foreground mt-1">{event.message_for_patient}</p>
              <Button size="sm" variant="ghost" className="mt-2" onClick={onAcknowledge}>Acknowledged</Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Default / generic fallback
  return (
    <Card className="glass-card animate-in slide-in-from-top-2">
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
            <Bell className="w-5 h-5 text-muted-foreground" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm">{event.message_for_patient}</p>
            <Button size="sm" variant="ghost" className="mt-2" onClick={onAcknowledge}>Dismiss</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
