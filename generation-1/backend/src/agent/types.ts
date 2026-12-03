export interface AgentConfig {
  maxIterations: number;
  maxTokens: number;
  enableReflection: boolean;
  enableCurator: boolean;
  /**
   * Receives visible text deltas as the model produces them. Only invoked for turns
   * eligible for live streaming (see the agent loop); clinical turns stay buffered so
   * Sentry can gate them. Post-generation safety checks can still replace the final
   * text, so callers must reconcile against `streamedText` on the response.
   */
  onToken?: (delta: string) => void;
  /**
   * Pipeline telemetry. The loop is a multi-stage system — classify, retrieve, compile,
   * call tools, generate, ground-check, gate, reconcile — and a UI that only shows the
   * final sentence hides all of it. Emitted as each stage begins and resolves.
   */
  onStage?: (event: StageEvent) => void;
}

export type StageName =
  | 'triage'
  | 'classify'
  | 'retrieve'
  | 'compile'
  | 'investigate'
  | 'tools'
  | 'generate'
  | 'ground'
  | 'sentry'
  | 'correct'
  | 'reconcile'
  | 'deliver';

export interface StageEvent {
  stage: StageName;
  status: 'start' | 'done' | 'skip';
  /** Short human-readable detail, e.g. the tool name or verdict. */
  detail?: string;
  /** Structured payload where the UI can use it (tool data, counts, verdicts). */
  data?: unknown;
  ms?: number;
}

export interface AgentResponse {
  text: string;
  iterations: number;
  totalTokens: number;
  toolsUsed: string[];
  guidelinesRetrieved: string[];
  reflectionRevised: boolean;
  hitLimit?: boolean;
  toolResults?: Array<{ tool: string; data: any }>;
  clinicalReasoning?: string | null;
  sentryVerdict?: string;
  selfCorrected?: boolean;
  investigation?: {
    leading: string | null;
    distinguishable: boolean;
    hypotheses: Array<{ id: string; label: string; score: number; for: number; against: number }>;
  };
  /** Text actually emitted via onToken, if this turn streamed. Compare with `text`. */
  streamedText?: string | null;
}

export interface SafetyResult {
  passed: boolean;
  reason?: string;
}

export interface ReflectionResult {
  needsRevision: boolean;
  feedback?: string;
}

export interface PatientContext {
  id: string;
  name: string | null;
  age: number | null;
  hf_type: string | null;
  nyha_class: number | null;
  ejection_fraction: number | null;
  medications: string[];
  allergies: string[];
  provider_name: string | null;
  provider_contact: string | null;
  lastMessage?: string;
  hasActiveAlerts?: boolean;
  recentWeight?: number | null;
  weightTrend?: string | null;
}

export interface ToolResult {
  success: boolean;
  data: Record<string, unknown>;
  alerts?: Array<{ severity: string; code: string; reason: string }>;
}

export interface Flag {
  severity: string;
  code: string;
  reason: string;
}
