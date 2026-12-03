'use client';

import { useEffect, useState, useCallback } from 'react';
import { patientApi } from '@/lib/api';
import { Bell, Check, X } from 'lucide-react';
import { IrisOrbField } from '@/components/IrisOrbField';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

export function ProactiveBanner() {
  const [event, setEvent] = useState<any | null>(null);
  const [visible, setVisible] = useState(false);
  const [patientId, setPatientId] = useState<string | null>(null);

  useEffect(() => {
    const id = localStorage.getItem('iris_patient_id');
    if (id) {
      setPatientId(id);
      
      // Request Notification permission for "outside the app" alerts
      if (typeof window !== 'undefined' && 'Notification' in window) {
        if (Notification.permission === 'default') {
          Notification.requestPermission();
        }
      }
    }
  }, []);

  const checkForEvents = useCallback(async () => {
    if (!patientId || visible) return;
    try {
      const data = await patientApi.getProactiveEvents(patientId);
      if (data.events && data.events.length > 0) {
        const newEvent = data.events[0];
        
        // Prevent re-showing the exact same event if we just dismissed it
        if (event && event.id === newEvent.id) return;
        
        setEvent(newEvent);
        setVisible(true);

        // Outside-the-app notification
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          // Only show system notification if tab is not focused
          if (document.hidden) {
            new Notification('Iris: Clinical Update', {
              body: newEvent.message,
              icon: '/favicon.ico', // fallback
            });
          }
        }
      }
    } catch { /* silently fail polling */ }
  }, [patientId, visible, event]);

  useEffect(() => {
    if (!patientId) return;
    checkForEvents();
    // Poll every 30 seconds
    const interval = setInterval(checkForEvents, 30000);
    return () => clearInterval(interval);
  }, [patientId, checkForEvents]);

  const handleAcknowledge = async () => {
    if (!event) return;
    setVisible(false);
    try {
      await patientApi.acknowledgeEvent(event.id, patientId!);
    } catch {
       // if it fails, it will just re-poll next cycle
    }
  };

  const handleDismiss = () => {
    setVisible(false);
  };

  if (!event) return null;

  return (
    <div 
      className={cn(
        "fixed top-4 left-0 right-0 z-[100] flex justify-center pointer-events-none transition-all duration-700 ease-in-out",
        visible ? "translate-y-0 opacity-100" : "-translate-y-24 opacity-0"
      )}
    >
      <div className="pointer-events-auto w-full max-w-lg mx-4">
        {/* The Glass Banner */}
        <div className="relative bg-white/70 dark:bg-black/80 backdrop-blur-3xl border border-[#D4A76A]/40 shadow-2xl rounded-2xl p-4 overflow-hidden group">
          
          {/* Subtle glowing ring decoration behind text */}
          <div className="absolute -right-10 -top-10 w-40 h-40 bg-[#D4A76A]/10 rounded-full blur-2xl" />

          <div className="relative flex items-start gap-4">
            
            {/* Miniature Iris Orb */}
            <div className="shrink-0 mt-1">
              <IrisOrbField phase="idle" />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <Bell className="w-3.5 h-3.5 text-[#D4A76A]" />
                <span className="text-xs font-semibold uppercase tracking-wider text-[#D4A76A]">Iris Proactive Alert</span>
              </div>
              <p className="text-sm font-medium leading-snug">
                {event.message}
              </p>
            </div>

            <div className="flex flex-col gap-2 shrink-0">
               <button 
                onClick={handleDismiss} 
                className="self-end text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Actions */}
          <div className="mt-4 flex items-center justify-end gap-2 relative z-10">
            {event.type === 'checkin_reminder' && (
              <Button 
                variant="outline" 
                className="h-8 text-xs bg-white/50 dark:bg-black/50 hover:bg-white dark:hover:bg-white/10"
                onClick={() => {
                  handleDismiss();
                  window.location.href = '/patient/checkin';
                }}
              >
                Start Check-in
              </Button>
            )}
            <Button 
              className="h-8 text-xs bg-[#D4A76A] hover:bg-[#c99a5e] text-white"
              onClick={handleAcknowledge}
            >
              <Check className="w-3.5 h-3.5 mr-1.5" /> Acknowledge
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
