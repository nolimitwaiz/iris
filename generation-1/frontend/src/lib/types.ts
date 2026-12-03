export interface Patient {
  id: string;
  name: string | null;
  age: number | null;
  hf_type: string | null;
  nyha_class: number | null;
  ejection_fraction: number | null;
  medications: string[];
  allergies: string[];
  provider_name: string | null;
  last_weight: number | null;
  notification_preferences: NotificationPrefs | null;
  created_at: string;
}

export interface NotificationPrefs {
  check_in_time: string;
  timezone: string;
  check_in_channel: string;
  reminder_if_missed_hours: number;
  weekly_summary_day: string;
}

export interface CheckIn {
  id: string;
  patient_id: string;
  weight_lbs: number | null;
  symptoms: string | null;
  mood: string | null;
  medications_taken: boolean;
  notes: string | null;
  created_at: string;
}

export interface ProactiveEvent {
  id: string;
  patient_id: string;
  event_type: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  message_for_patient: string | null;
  message_for_provider: string | null;
  trigger_reason: string;
  trigger_data: any;
  status: string;
  created_at: string;
}

export interface Escalation {
  id: string;
  patient_id: string;
  reason: string;
  urgency: string;
  recommended_action: string;
  resolved: boolean;
  source: string;
  created_at: string;
  patients?: { name: string; age: number; hf_type: string; nyha_class: number };
}

export interface ClinicalInsight {
  id: string;
  patient_id: string;
  insight_type: string;
  summary: string;
  supporting_data: any;
  severity: string;
  created_at: string;
}

export interface Appointment {
  id: string;
  patient_id: string;
  provider_name: string | null;
  appointment_type: string | null;
  scheduled_at: string;
  location: string | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  image?: string;
  toolResults?: Array<{ tool: string; data: any }>;
  flags?: Array<{ severity: string; code: string; reason: string }>;
  metricsCaptured?: Record<string, unknown>;
  timestamp: Date;
}

export type UserRole = 'patient' | 'provider';
