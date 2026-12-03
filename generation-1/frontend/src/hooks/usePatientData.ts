'use client';
import { useState, useEffect } from 'react';
import { patientApi } from '@/lib/api';
import type { Patient, CheckIn, Appointment } from '@/lib/types';

export function usePatientData(patientId: string | null) {
  const [patient, setPatient] = useState<Patient | null>(null);
  const [checkins, setCheckins] = useState<CheckIn[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!patientId) { setLoading(false); return; }

    const load = async () => {
      try {
        const [patientData, historyData, apptData] = await Promise.all([
          patientApi.getPatient(patientId).catch(() => null),
          patientApi.getHistory(patientId, 7).catch(() => ({ checkins: [] })),
          patientApi.getAppointments(patientId).catch(() => ({ appointments: [] })),
        ]);
        if (patientData) setPatient(patientData);
        setCheckins(historyData.checkins || []);
        setAppointments(apptData.appointments || []);
      } catch { /* silent */ }
      setLoading(false);
    };

    load();
  }, [patientId]);

  return { patient, checkins, appointments, loading, setPatient };
}
