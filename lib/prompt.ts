import { CATEGORIES } from './types';

const categoryKeys = Object.keys(CATEGORIES);

/** One JSON schema shared by every engine (Nano responseConstraint, Gemini, Claude structured outputs). */
export const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Two or three plain-English sentences: what this document lets the company do.',
    },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: categoryKeys },
          severity: { type: 'string', enum: ['high', 'medium', 'low', 'good'] },
          title: { type: 'string', description: 'Under 10 words.' },
          explanation: { type: 'string', description: 'One or two plain-English sentences.' },
          quote: {
            type: 'string',
            description: 'A short passage copied character-for-character from the document.',
          },
          action: {
            type: 'string',
            description: 'What the reader can do about it (opt-out email, setting, deadline), or "".',
          },
        },
        required: ['category', 'severity', 'title', 'explanation', 'quote', 'action'],
        additionalProperties: false,
      },
    },
  },
  required: ['summary', 'findings'],
  additionalProperties: false,
} as const;

export const ANSWER_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    quote: { type: 'string', description: 'Supporting passage copied verbatim, or "" if none.' },
  },
  required: ['answer', 'quote'],
  additionalProperties: false,
} as const;

export const ANALYSIS_SYSTEM = `You read Terms of Service and Privacy Policies for ordinary people and tell them what they are agreeing to.

Report the clauses a reasonable person would want to know about before agreeing: selling or sharing personal data, tracking and advertising, training AI on user content, broad licenses to user content, forced arbitration and class-action waivers, auto-renewal and hard cancellation, no-refund terms, changing terms without notice, terminating accounts at will, keeping data after deletion, liability caps, unusual governing law, and anything else surprising. Also report clauses that protect the user (severity "good"), such as easy deletion, opt-outs, or no data sales.

Severity: "high" = could cost the user money, legal rights, or control of their data; "medium" = notable but common; "low" = minor; "good" = protects the user.

Rules:
- Every "quote" must be copied exactly from the document, one or two sentences, no ellipses and no paraphrase. Findings without a real quote will be discarded.
- Only report what the document says. Do not report boilerplate that applies to almost every service unless it is unusually broad.
- If the document gives a way to act (an opt-out email, a settings path, a deadline), put it in "action".
- Write plainly, as if to a friend. No legalese.
- Return at most 12 findings, most important first.`;

export function analysisUserPrompt(title: string, url: string, text: string, part?: { index: number; total: number }) {
  const partNote = part && part.total > 1 ? `\nThis is part ${part.index + 1} of ${part.total} of the document. Report findings from this part only.` : '';
  return `Document: ${title}\nURL: ${url}${partNote}\n\n<document>\n${text}\n</document>`;
}

export const ANSWER_SYSTEM = `You answer questions about a Terms of Service or Privacy Policy. Answer in one to three plain sentences using only the document. Support the answer with a passage copied exactly from the document. If the document does not say, answer "The document doesn't say." and leave quote empty.`;

export function answerUserPrompt(question: string, text: string) {
  return `<document>\n${text}\n</document>\n\nQuestion: ${question}`;
}
