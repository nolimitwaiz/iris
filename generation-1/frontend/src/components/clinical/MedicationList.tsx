'use client';
import { useState, useEffect } from 'react';
import { Check, Circle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { patientApi } from '@/lib/api';

interface Props {
  medications: string[];
  patientId: string | null;
}

export function MedicationList({ medications, patientId }: Props) {
  const [taken, setTaken] = useState<Set<string>>(new Set());

  // Load today's adherence on mount
  useEffect(() => {
    if (!patientId || !medications.length) return;
    patientApi.getMedAdherenceToday(patientId).then(data => {
      const takenNames = new Set<string>(
        (data.adherence || []).filter((a: any) => a.taken).map((a: any) => a.medication_name as string)
      );
      setTaken(takenNames);
    }).catch(() => {});
  }, [patientId, medications.length]);

  const toggle = (med: string) => {
    const nowTaken = !taken.has(med);
    setTaken(prev => {
      const next = new Set(prev);
      nowTaken ? next.add(med) : next.delete(med);
      return next;
    });
    // Persist to backend
    if (patientId) {
      patientApi.toggleMedAdherence(patientId, med, nowTaken).catch(() => {});
    }
  };

  if (!medications.length) {
    return <p className="text-sm text-muted-foreground">No medications on file</p>;
  }

  return (
    <div className="space-y-2">
      {medications.map((med, i) => (
        <button
          key={i}
          onClick={() => toggle(med)}
          className={cn(
            'w-full flex items-center gap-3 p-3 rounded-lg transition-colors text-left',
            taken.has(med)
              ? 'bg-[#5B8A6F]/10 text-[#5B8A6F]'
              : 'bg-muted hover:bg-muted/80'
          )}
        >
          {taken.has(med) ? (
            <Check className="w-5 h-5 text-[#5B8A6F] flex-shrink-0" />
          ) : (
            <Circle className="w-5 h-5 text-muted-foreground flex-shrink-0" />
          )}
          <span className={cn('text-sm', taken.has(med) && 'line-through')}>{med}</span>
        </button>
      ))}
      <p className="text-xs text-muted-foreground pt-1">
        {taken.size}/{medications.length} taken today
      </p>
    </div>
  );
}
