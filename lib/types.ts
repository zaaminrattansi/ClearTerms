export const CATEGORIES = {
  data_sharing: 'Data sale & sharing',
  tracking_ads: 'Tracking & ads',
  ai_training: 'AI training on your data',
  content_license: 'License to your content',
  arbitration: 'Arbitration & class-action waiver',
  auto_renewal: 'Auto-renewal & cancellation',
  refunds: 'Refunds & payments',
  unilateral_changes: 'Changes without notice',
  termination: 'Account termination',
  data_retention: 'Data retention & deletion',
  liability: 'Liability limits',
  jurisdiction: 'Governing law',
  children: 'Children',
  security: 'Security',
  user_rights: 'Your rights',
  other: 'Other',
} as const;

export type Category = keyof typeof CATEGORIES;
export type Severity = 'high' | 'medium' | 'low' | 'good';

/** A finding exactly as a model returns it. */
export interface RawFinding {
  category: Category;
  severity: Severity;
  title: string;
  explanation: string;
  /** Verbatim text copied from the document. */
  quote: string;
  /** Concrete step the reader can take (opt-out address, settings path), or "". */
  action: string;
}

/** A finding after we have checked its quote against the document. */
export interface Finding extends RawFinding {
  id: string;
  /** True when the quote was found in the document text. */
  verified: boolean;
  /** True when the quote sits in a paragraph added since the last analysis. */
  isNew?: boolean;
}

export type Grade = 'A' | 'B' | 'C' | 'D' | 'F';

export interface Analysis {
  summary: string;
  findings: Finding[];
  grade: Grade;
  score: number;
  engine: EngineId;
  model: string;
  /** How many model calls the document needed (more than 1 means it was chunked). */
  parts: number;
  analyzedAt: number;
}

export interface PageDoc {
  url: string;
  title: string;
  paragraphs: string[];
  /** Heuristic: does this look like a ToS / privacy policy? */
  looksLegal: boolean;
}

export type EngineId = 'nano' | 'gemini' | 'claude';

export interface Answer {
  answer: string;
  quote: string;
  verified: boolean;
}
