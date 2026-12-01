import type { Finding, Grade } from './types';

const WEIGHT = { high: 16, medium: 7, low: 2, good: -4 } as const;

/**
 * Deterministic grade from the findings, so the letter is explainable and
 * does not depend on the model's mood. Unverified findings count half.
 */
export function gradeFindings(findings: Finding[]): { grade: Grade; score: number } {
  let penalty = 0;
  let bonus = 0;
  for (const f of findings) {
    const w = WEIGHT[f.severity] * (f.verified ? 1 : 0.5);
    if (w > 0) penalty += w;
    else bonus += -w;
  }
  const score = Math.round(Math.max(0, Math.min(100, 100 - penalty + Math.min(bonus, 12))));
  const grade: Grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : score >= 40 ? 'D' : 'F';
  return { grade, score };
}

const ORDER = { high: 0, medium: 1, low: 2, good: 3 } as const;

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || Number(b.verified) - Number(a.verified));
}
