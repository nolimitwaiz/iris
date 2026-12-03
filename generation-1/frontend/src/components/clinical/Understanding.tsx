'use client';

export interface Inferred {
  weightTrend?: string | null;
  nyhaClass?: number | null;
  mood?: string | null;
  symptoms?: string[] | null;
  lastHeard?: Date | null;
}

/**
 * What Iris currently understands — stated as direction, not readings.
 *
 * Deliberately not a vitals dashboard. The moment this surface shows "195 lbs" it has
 * asked the patient to think like a chart, which is the interaction we're removing. A
 * trajectory is what a person actually wants to know, and it's what the model predicts.
 */

const TREND_COPY: Record<string, string> = {
  increasing: 'Your weight has been climbing',
  rising: 'Your weight has been climbing',
  decreasing: 'Your weight has been coming down',
  falling: 'Your weight has been coming down',
  stable: 'Your weight has been steady',
  insufficient_data: '',
};

const NYHA_COPY: Record<number, string> = {
  1: 'Activity hasn’t been limiting you',
  2: 'You get winded with ordinary activity',
  3: 'Small efforts are leaving you short of breath',
  4: 'You’re short of breath even at rest',
};

export function Understanding({ inferred }: { inferred: Inferred }) {
  const lines: string[] = [];

  const trend = inferred.weightTrend ? TREND_COPY[inferred.weightTrend] : '';
  if (trend) lines.push(trend);

  if (inferred.nyhaClass && NYHA_COPY[inferred.nyhaClass]) {
    lines.push(NYHA_COPY[inferred.nyhaClass]);
  }

  const symptoms = inferred.symptoms?.filter(Boolean) || [];
  if (symptoms.length) {
    lines.push(`You’ve mentioned ${symptoms.slice(0, 3).join(', ')}`);
  }

  if (!lines.length) {
    return (
      <p className="text-sm text-foreground/25 leading-relaxed">
        Iris hasn’t heard enough yet.
      </p>
    );
  }

  return (
    <div className="space-y-1.5">
      {lines.map((l, i) => (
        <p key={i} className="text-sm text-foreground/55 leading-relaxed">{l}</p>
      ))}
    </div>
  );
}
