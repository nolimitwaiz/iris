export interface ResponseScore {
  grounding: number;    // 0-1: how well grounded in guidelines
  specificity: number;  // 0-1: references specific patient data
  tone: number;         // 0-1: warm but professional
  overall: number;
}

export function scoreResponse(response: string, guidelinesUsed: number, patientDataReferenced: boolean): ResponseScore {
  const grounding = Math.min(guidelinesUsed / 3, 1);
  const specificity = patientDataReferenced ? 0.8 : 0.3;

  // Tone heuristics
  let tone = 0.7;
  if (/\b(I hear you|I understand|that makes sense|thank you for sharing)\b/i.test(response)) tone += 0.15;
  if (/\b(bullet|list|firstly|secondly)\b/i.test(response)) tone -= 0.2;
  if (response.split(/[.!?]/).length <= 5) tone += 0.1; // brevity bonus
  tone = Math.max(0, Math.min(1, tone));

  return {
    grounding,
    specificity,
    tone,
    overall: (grounding + specificity + tone) / 3,
  };
}
