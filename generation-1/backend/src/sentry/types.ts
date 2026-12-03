export interface SentryInput {
  userMessage: string;
  responseText: string;
  clinicalReasoning: string | null;
  toolResults: Array<{ tool: string; data: any }>;
  compiledState?: any;
  patientContext: {
    id?: string;
    name?: string;
    age?: number;
    hfType?: string;
    nyhaClass?: number;
    medications?: string[];
  };
}

export interface SentryIssue {
  type: 'accuracy' | 'safety' | 'uncertainty' | 'acuity' | 'appropriateness';
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  suggestion: string;
}

export interface SentryEvaluation {
  verdict: 'approved' | 'flagged' | 'held';
  confidence: number;
  reasoning: string;
  issues: SentryIssue[];
  metrics: {
    accuracy_score?: number;
    safety_score?: number;
    hallucination_score?: number;
    uncertainty_handling?: number;
    acuity_match?: number;
    appropriateness?: number;
  };
  checksRun?: string[];
  checkResults?: Record<string, any>;
  evaluatedAt: Date;
  latencyMs?: number;
  evaluationError?: string;
}
