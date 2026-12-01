/**
 * ClearTerms evaluation.
 *
 *   npm run eval -- --dry                      # build the dataset, no model calls
 *   GEMINI_API_KEY=… npm run eval -- --engine gemini
 *   ANTHROPIC_API_KEY=… npm run eval -- --engine claude --model claude-sonnet-5-5
 *   npm run eval -- --engine gemini --fixture  # the built-in fictional policy only
 *
 * For each policy document labelled on ToS;DR, ClearTerms analyzes the live document and
 * we compare the categories it flags with the categories ToS;DR's reviewers flagged.
 * ToS;DR labels are incomplete for most services, so precision here is a lower bound:
 * a "false positive" is often a real clause nobody has labelled yet.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';
import { analyzeDoc } from '../lib/analyze';
import { geminiEngine } from '../lib/engines/gemini';
import { claudeEngine } from '../lib/engines/claude';
import { CLAUDE_DEFAULT, GEMINI_DEFAULT } from '../lib/engines/models';
import { extractFromHtml } from '../lib/page';
import type { Engine } from '../lib/engines';
import type { Analysis, Category, PageDoc } from '../lib/types';
import { CATEGORIES } from '../lib/types';
import { loadService, type EvalDoc } from './tosdr';
import { FIXTURE_EXPECTED, FIXTURE_SECTIONS, FIXTURE_TITLE, FIXTURE_URL } from '../dev/fixture';

const DEFAULT_SERVICES = ['Spotify', 'Reddit', 'Discord', 'Duolingo', 'Zoom', 'Dropbox', 'Notion', 'Pinterest', 'GitHub', 'Signal', 'Netflix', 'LinkedIn'];

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

// extractFromHtml uses DOMParser, which Node lacks.
globalThis.DOMParser = class {
  parseFromString(html: string) {
    return parseHTML(html).document;
  }
} as unknown as typeof DOMParser;

function makeEngine(): Engine {
  const engine = opt('engine') ?? 'gemini';
  if (engine === 'gemini') {
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error('Set GEMINI_API_KEY');
    return geminiEngine(key, opt('model') ?? GEMINI_DEFAULT);
  }
  if (engine === 'claude') {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error('Set ANTHROPIC_API_KEY');
    return claudeEngine(key, opt('model') ?? CLAUDE_DEFAULT);
  }
  throw new Error('--engine must be gemini or claude (the on-device model only runs inside Chrome)');
}

async function fetchPolicy(url: string): Promise<PageDoc | null> {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh) ClearTerms-eval', 'Accept-Language': 'en' } });
    if (!res.ok) return null;
    const doc = extractFromHtml(await res.text(), res.url || url);
    // Skip JS-rendered pages and bot walls: too little text to be the policy.
    return doc.paragraphs.join(' ').length > 2000 ? doc : null;
  } catch {
    return null;
  }
}

type Key = `${Category}:${'concern' | 'good'}`;
const keysOf = (a: Analysis, verifiedOnly: boolean): Set<Key> =>
  new Set(a.findings.filter((f) => !verifiedOnly || f.verified).map((f) => `${f.category}:${f.severity === 'good' ? 'good' : 'concern'}` as Key));

interface Row {
  service: string;
  doc: string;
  expected: Key[];
  predicted: Key[];
  grade: string;
  tosdrRating: string;
  findings: number;
  verified: number;
  seconds: number;
}

async function main() {
  let items: { evalDoc: EvalDoc; page: PageDoc }[] = [];

  if (flag('fixture')) {
    items.push({
      evalDoc: { service: 'Driftwood (fixture)', rating: 'n/a', docName: FIXTURE_TITLE, url: FIXTURE_URL, expected: FIXTURE_EXPECTED.map((category) => ({ category, polarity: 'concern' as const, title: category })) },
      page: { url: FIXTURE_URL, title: FIXTURE_TITLE, paragraphs: FIXTURE_SECTIONS.flatMap(([h, ps]) => [h, ...ps]), looksLegal: true },
    });
  } else {
    const services = (opt('services')?.split(',') ?? DEFAULT_SERVICES).map((s) => s.trim());
    for (const s of services) {
      try {
        const docs = await loadService(s);
        for (const d of docs) {
          const page = await fetchPolicy(d.url);
          // Some services list one page under two document names (or two URLs that
          // redirect to the same page): merge their labels instead of scoring it twice.
          const dup = page && items.find((i) => i.page.paragraphs.join('\n') === page.paragraphs.join('\n'));
          if (dup) {
            const have = new Set(dup.evalDoc.expected.map((e) => `${e.category}:${e.polarity}`));
            dup.evalDoc.expected.push(...d.expected.filter((e) => !have.has(`${e.category}:${e.polarity}`)));
            continue;
          }
          if (page) items.push({ evalDoc: d, page });
          else console.warn(`  skip ${d.service} / ${d.docName}: couldn't extract ${d.url}`);
        }
        console.log(`${s}: ${docs.length} labelled document(s)`);
      } catch (e) {
        console.warn(`  skip ${s}: ${(e as Error).message}`);
      }
    }
    const limit = Number(opt('limit') ?? 0);
    if (limit) items = items.slice(0, limit);
  }

  console.log(`\n${items.length} documents, ${items.reduce((n, i) => n + i.evalDoc.expected.length, 0)} labels`);
  if (flag('dry')) {
    for (const { evalDoc, page } of items) console.log(`- ${evalDoc.service} / ${evalDoc.docName}: ${page.paragraphs.join(' ').length} chars, ${evalDoc.expected.map((e) => `${e.category}:${e.polarity}`).join(', ')}`);
    return;
  }

  const engine = makeEngine();
  const verifiedOnly = !flag('include-unverified');
  const rows: Row[] = [];
  for (const { evalDoc, page } of items) {
    const t0 = Date.now();
    process.stdout.write(`${evalDoc.service} / ${evalDoc.docName} … `);
    try {
      const a = await analyzeDoc(page, engine);
      const row: Row = {
        service: evalDoc.service,
        doc: evalDoc.docName,
        expected: evalDoc.expected.map((e) => `${e.category}:${e.polarity}` as Key),
        predicted: [...keysOf(a, verifiedOnly)],
        grade: a.grade,
        tosdrRating: evalDoc.rating,
        findings: a.findings.length,
        verified: a.findings.filter((f) => f.verified).length,
        seconds: (Date.now() - t0) / 1000,
      };
      rows.push(row);
      console.log(`grade ${a.grade}, ${row.verified}/${row.findings} quotes verified`);
    } catch (e) {
      console.log(`error: ${(e as Error).message}`);
    }
  }

  const report = score(rows);
  await mkdir(new URL('./results/', import.meta.url), { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const base = new URL(`./results/${engine.id}-${engine.model}-${stamp}`, import.meta.url);
  await writeFile(`${base.pathname}.json`, JSON.stringify({ engine: engine.id, model: engine.model, verifiedOnly, rows, report }, null, 2));
  await writeFile(`${base.pathname}.md`, report.markdown);
  console.log(`\n${report.markdown}\nSaved ${base.pathname}.{json,md}`);
}

function score(rows: Row[]) {
  const per = new Map<Key, { tp: number; fp: number; fn: number }>();
  const bump = (k: Key, field: 'tp' | 'fp' | 'fn') => {
    const s = per.get(k) ?? { tp: 0, fp: 0, fn: 0 };
    s[field]++;
    per.set(k, s);
  };
  let quotes = 0;
  let verified = 0;
  for (const r of rows) {
    const exp = new Set(r.expected);
    const pred = new Set(r.predicted);
    for (const k of pred) bump(k, exp.has(k) ? 'tp' : 'fp');
    for (const k of exp) if (!pred.has(k)) bump(k, 'fn');
    quotes += r.findings;
    verified += r.verified;
  }
  const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : '–');
  let TP = 0;
  let FP = 0;
  let FN = 0;
  const lines = [...per.entries()]
    .filter(([, s]) => s.tp + s.fn > 0)
    .sort((a, b) => b[1].tp + b[1].fn - (a[1].tp + a[1].fn))
    .map(([k, s]) => {
      TP += s.tp;
      FP += s.fp;
      FN += s.fn;
      const [cat, pol] = k.split(':') as [Category, string];
      return `| ${CATEGORIES[cat]} (${pol}) | ${s.tp + s.fn} | ${pct(s.tp, s.tp + s.fn)} | ${pct(s.tp, s.tp + s.fp)} |`;
    });
  const markdown = [
    `**${rows.length} documents.** Recall ${pct(TP, TP + FN)}, precision ${pct(TP, TP + FP)} (lower bound), quotes verified ${pct(verified, quotes)}.`,
    '',
    '| Category | Labelled | Recall | Precision |',
    '|---|---:|---:|---:|',
    ...lines,
  ].join('\n');
  return { recall: TP / (TP + FN || 1), precision: TP / (TP + FP || 1), quoteVerification: verified / (quotes || 1), markdown };
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
