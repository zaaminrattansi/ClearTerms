import { describe, expect, it } from 'vitest';
import { canonicalUrl, chunkParagraphs, diffParagraphs, hash, normalize, quoteInDoc, relevantText } from '../lib/text';
import { gradeFindings } from '../lib/grade';
import { mergeFindings } from '../lib/analyze';
import { parseJson } from '../lib/engines/common';
import type { Finding, RawFinding } from '../lib/types';

const DOC = `We may share your personal information with advertising partners. You agree that any dispute will be resolved by binding arbitration, and you waive the right to participate in a class action.
You can delete your account at any time from Settings → Privacy, and we will erase your data within 30 days.`;

describe('quoteInDoc', () => {
  it('accepts exact quotes regardless of case and whitespace', () => {
    expect(quoteInDoc('we may share your  personal information with ADVERTISING partners', DOC)).toBe(true);
  });
  it('accepts curly quotes and dashes', () => {
    expect(quoteInDoc('You can delete your account at any time from Settings → Privacy', DOC)).toBe(true);
  });
  it('tolerates small punctuation drift', () => {
    expect(quoteInDoc('any dispute will be resolved by binding arbitration and you waive the right to participate in a class action', DOC)).toBe(true);
  });
  it('rejects paraphrases', () => {
    expect(quoteInDoc('We sell your data to anyone who pays us for it', DOC)).toBe(false);
  });
  it('rejects tiny quotes', () => {
    expect(quoteInDoc('we may', DOC)).toBe(false);
  });
});

describe('chunkParagraphs', () => {
  it('keeps paragraphs whole when they fit', () => {
    const chunks = chunkParagraphs(['a'.repeat(40), 'b'.repeat(40), 'c'.repeat(40)], 90);
    expect(chunks).toHaveLength(2);
    expect(chunks.every((c) => c.length <= 90)).toBe(true);
  });
  it('splits oversize paragraphs', () => {
    const long = Array.from({ length: 50 }, (_, i) => `Sentence number ${i}.`).join(' ');
    const chunks = chunkParagraphs([long], 120);
    expect(chunks.length).toBeGreaterThan(5);
    expect(chunks.every((c) => c.length <= 120)).toBe(true);
    expect(chunks.join(' ').replace(/\s+/g, ' ')).toContain('Sentence number 49.');
  });
});

describe('relevantText', () => {
  it('returns everything when it fits', () => {
    expect(relevantText('refund?', ['one', 'two'], 1000)).toBe('one\ntwo');
  });
  it('picks the passage about the question', () => {
    const paras = [...Array.from({ length: 40 }, (_, i) => `Filler paragraph ${i} about cookies and the weather. `.repeat(8)), 'Refunds: all purchases are final and no refunds are given.'];
    const text = relevantText('Can I get a refund?', paras, 1600);
    expect(text).toContain('no refunds');
  });
});

describe('diffParagraphs', () => {
  it('finds added and removed paragraphs, ignoring whitespace', () => {
    const d = diffParagraphs(['A  one', 'B two', 'C three'], ['a one', 'C three', 'D four']);
    expect(d.added).toEqual(['D four']);
    expect(d.removed).toEqual(['B two']);
  });
});

describe('hash / canonicalUrl', () => {
  it('is stable and sensitive', () => {
    expect(hash('abc')).toBe(hash('abc'));
    expect(hash('abc')).not.toBe(hash('abd'));
  });
  it('drops fragments, tracking params and trailing slashes', () => {
    expect(canonicalUrl('https://x.com/terms/?utm_source=a&lang=en#section-3')).toBe('https://x.com/terms/?lang=en');
    expect(canonicalUrl('https://x.com/privacy/')).toBe('https://x.com/privacy');
  });
});

const f = (severity: Finding['severity'], verified = true): Finding => ({
  id: 'x',
  category: 'other',
  severity,
  title: 't',
  explanation: 'e',
  quote: 'q',
  action: '',
  verified,
});

describe('gradeFindings', () => {
  it('gives an A to a clean policy', () => {
    expect(gradeFindings([f('good'), f('low')]).grade).toBe('A');
  });
  it('gives an F to a hostile one', () => {
    expect(gradeFindings([f('high'), f('high'), f('high'), f('high'), f('medium')]).grade).toBe('F');
  });
  it('counts unverified findings at half weight', () => {
    expect(gradeFindings([f('high', false)]).score).toBeGreaterThan(gradeFindings([f('high', true)]).score);
  });
  it('caps the bonus from good clauses', () => {
    const many = Array.from({ length: 20 }, () => f('good'));
    expect(gradeFindings([...many, f('high'), f('high')]).score).toBeLessThan(100);
  });
});

describe('mergeFindings', () => {
  const raw = (quote: string, severity: RawFinding['severity'] = 'high', category = 'data_sharing'): RawFinding => ({
    category: category as RawFinding['category'],
    severity,
    title: 'Shares data',
    explanation: 'x',
    quote,
    action: '',
  });

  it('verifies quotes, dedupes, and sorts by severity', () => {
    const out = mergeFindings(
      [
        raw('You can delete your account at any time from Settings', 'good', 'user_rights'),
        raw('We may share your personal information with advertising partners.'),
        raw('we may share your personal information with advertising partners'),
        raw('We sell everything we know about you to data brokers.', 'medium'),
      ],
      DOC,
    );
    expect(out.map((x) => x.severity)).toEqual(['high', 'medium', 'good']);
    expect(out[0].verified).toBe(true);
    expect(out[1].verified).toBe(false);
  });

  it('repairs unknown categories and severities', () => {
    const out = mergeFindings([{ ...raw('We may share your personal information with advertising partners'), category: 'nonsense' as never, severity: 'extreme' as never }], DOC);
    expect(out[0].category).toBe('other');
    expect(out[0].severity).toBe('medium');
  });

  it('marks findings that quote newly added paragraphs', () => {
    const added = ['You agree that any dispute will be resolved by binding arbitration, and you waive the right to participate in a class action.'];
    const out = mergeFindings([raw('any dispute will be resolved by binding arbitration'), raw('We may share your personal information with advertising partners')], DOC, added);
    expect(out.find((x) => x.quote.includes('arbitration'))?.isNew).toBe(true);
    expect(out.find((x) => x.quote.includes('advertising'))?.isNew).toBe(false);
  });
});

describe('parseJson', () => {
  it('handles code fences and stray prose', () => {
    expect(parseJson<{ a: number }>('```json\n{"a":1}\n```').a).toBe(1);
    expect(parseJson<{ a: number }>('Here you go: {"a":2} hope that helps').a).toBe(2);
  });
  it('throws a friendly error on garbage', () => {
    expect(() => parseJson('nope')).toThrow(/valid JSON/);
  });
});

describe('normalize', () => {
  it('maps typographic characters', () => {
    expect(normalize('“Don’t” — ok')).toBe('"don\'t" - ok');
  });
});
