import type { Engine } from './engines';
import { ANALYSIS_SCHEMA, ANALYSIS_SYSTEM, ANSWER_SCHEMA, ANSWER_SYSTEM, analysisUserPrompt, answerUserPrompt } from './prompt';
import { chunkParagraphs, normalize, paragraphOf, quoteInDoc, relevantText } from './text';
import { gradeFindings, sortFindings } from './grade';
import { CATEGORIES, type Analysis, type Answer, type Finding, type PageDoc, type RawFinding } from './types';

interface RawAnalysis {
  summary: string;
  findings: RawFinding[];
}

const SUMMARY_SYSTEM = 'You write a two-sentence plain-English summary of what a Terms of Service or Privacy Policy lets a company do, given a list of its key clauses.';
const SUMMARY_SCHEMA = { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'], additionalProperties: false } as const;

export interface AnalyzeOptions {
  signal?: AbortSignal;
  onProgress?: (msg: string) => void;
  /** Paragraphs added since the last analysis; findings quoting them get marked "new". */
  addedParagraphs?: string[];
}

export async function analyzeDoc(doc: PageDoc, engine: Engine, opts: AnalyzeOptions = {}): Promise<Analysis> {
  const fullText = doc.paragraphs.join('\n');
  const chunks = chunkParagraphs(doc.paragraphs, engine.maxChars);
  const raws: RawAnalysis[] = [];

  for (let i = 0; i < chunks.length; i++) {
    opts.onProgress?.(chunks.length > 1 ? `Reading part ${i + 1} of ${chunks.length}…` : 'Reading the document…');
    const raw = await engine.complete<RawAnalysis>(
      ANALYSIS_SYSTEM,
      analysisUserPrompt(doc.title, doc.url, chunks[i], { index: i, total: chunks.length }),
      ANALYSIS_SCHEMA,
      opts.signal,
    );
    raws.push(raw);
  }

  const findings = mergeFindings(raws.flatMap((r) => r.findings ?? []), fullText, opts.addedParagraphs);

  let summary = raws[0]?.summary ?? '';
  if (raws.length > 1) {
    opts.onProgress?.('Writing the summary…');
    const list = findings.map((f) => `- [${f.severity}] ${f.title}: ${f.explanation}`).join('\n');
    try {
      summary = (await engine.complete<{ summary: string }>(SUMMARY_SYSTEM, `Key clauses:\n${list}`, SUMMARY_SCHEMA, opts.signal)).summary;
    } catch {
      // Keep the first part's summary; the findings are what matter.
    }
  }

  const { grade, score } = gradeFindings(findings);
  return { summary, findings, grade, score, engine: engine.id, model: engine.model, parts: chunks.length, analyzedAt: Date.now() };
}

/** Validate, verify quotes against the document, de-duplicate, and order findings. */
export function mergeFindings(raw: RawFinding[], fullText: string, addedParagraphs?: string[]): Finding[] {
  const seen = new Set<string>();
  const out: Finding[] = [];
  for (const r of raw) {
    if (!r || typeof r.title !== 'string' || typeof r.quote !== 'string') continue;
    const category = r.category in CATEGORIES ? r.category : 'other';
    const severity = (['high', 'medium', 'low', 'good'] as const).includes(r.severity) ? r.severity : 'medium';
    const key = normalize(r.quote).slice(0, 60) || `${category}:${normalize(r.title)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const verified = quoteInDoc(r.quote, fullText);
    const isNew = !!addedParagraphs?.length && verified && paragraphOf(r.quote, addedParagraphs) >= 0;
    out.push({
      ...r,
      category,
      severity,
      action: r.action ?? '',
      id: `f${out.length}`,
      verified,
      isNew,
    });
  }
  return sortFindings(out).slice(0, 20);
}

export async function askDoc(question: string, doc: PageDoc, engine: Engine, signal?: AbortSignal): Promise<Answer> {
  const text = relevantText(question, doc.paragraphs, engine.maxChars);
  const raw = await engine.complete<{ answer: string; quote: string }>(ANSWER_SYSTEM, answerUserPrompt(question, text), ANSWER_SCHEMA, signal);
  const quote = raw.quote ?? '';
  return { answer: raw.answer ?? '', quote, verified: !!quote && quoteInDoc(quote, doc.paragraphs.join('\n')) };
}
