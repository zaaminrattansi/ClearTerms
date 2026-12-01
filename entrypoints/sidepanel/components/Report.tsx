import { useMemo, useState } from 'react';
import { askDoc } from '@/lib/analyze';
import { getEngine, EngineError } from '@/lib/engines';
import type { DocRecord, Settings } from '@/lib/storage';
import { clearHighlight, highlightQuote } from '@/lib/tab';
import type { DocDiff } from '@/lib/text';
import { CATEGORIES, type Answer, type Category, type Finding, type PageDoc } from '@/lib/types';
import { exportCard } from '../exportCard';
import { GradeBadge, timeAgo } from './bits';

interface Props {
  record: DocRecord;
  doc?: PageDoc;
  diff?: DocDiff;
  unchanged?: boolean;
  /** Set when the live page no longer matches the saved analysis. */
  stale?: DocDiff;
  remote?: boolean;
  tabId?: number;
  settings: Settings;
  onRecheck: () => void;
}

export function Report({ record, doc, diff, unchanged, stale, remote, tabId, settings, onRecheck }: Props) {
  const { analysis } = record;
  const [filter, setFilter] = useState<'all' | 'concerns' | 'good' | 'new'>('all');
  const [active, setActive] = useState<string | null>(null);
  const [missing, setMissing] = useState<Set<string>>(new Set());

  const counts = useMemo(() => {
    const c = { high: 0, medium: 0, low: 0, good: 0, new: 0 };
    for (const f of analysis.findings) {
      c[f.severity]++;
      if (f.isNew) c.new++;
    }
    return c;
  }, [analysis]);

  const shown = analysis.findings.filter((f) =>
    filter === 'all' ? true : filter === 'good' ? f.severity === 'good' : filter === 'new' ? f.isNew : f.severity !== 'good',
  );

  const jump = async (f: Finding) => {
    if (!tabId) return;
    if (active === f.id) {
      setActive(null);
      clearHighlight(tabId);
      return;
    }
    setActive(f.id);
    const found = await highlightQuote(tabId, f.quote);
    if (!found) setMissing((m) => new Set(m).add(f.id));
  };

  const prevGrade = record.previous?.[0];

  return (
    <section className="report">
      <div className="grade-card">
        <GradeBadge grade={analysis.grade} size="lg" />
        <div className="grade-text">
          <div className="grade-host">{record.host}</div>
          <div className="grade-title" title={record.title}>
            {record.title}
          </div>
          <div className="grade-counts">
            {counts.high > 0 && <span className="pill high">{counts.high} serious</span>}
            {counts.medium > 0 && <span className="pill medium">{counts.medium} notable</span>}
            {counts.good > 0 && <span className="pill good">{counts.good} in your favor</span>}
          </div>
        </div>
      </div>

      <p className="summary">{analysis.summary}</p>

      {stale && (
        <div className="callout change">
          <strong>This policy has changed since you analyzed it {timeAgo(analysis.analyzedAt)}.</strong>
          <p>
            {stale.added.length} paragraph{stale.added.length === 1 ? '' : 's'} added, {stale.removed.length} removed.
          </p>
          <button className="btn primary small" onClick={onRecheck}>
            See what changed
          </button>
        </div>
      )}

      {diff && (
        <div className="callout change">
          <strong>
            This policy changed since you last checked{prevGrade ? ` (${timeAgo(prevGrade.analyzedAt)})` : ''}
            {prevGrade && prevGrade.grade !== analysis.grade ? ` (grade ${prevGrade.grade} → ${analysis.grade})` : ''}.
          </strong>
          <p>
            {diff.added.length} paragraph{diff.added.length === 1 ? '' : 's'} added, {diff.removed.length} removed.
            {counts.new > 0 && ` ${counts.new} finding${counts.new === 1 ? ' is' : 's are'} from new text.`}
          </p>
          <details>
            <summary>Show the changed text</summary>
            {diff.added.slice(0, 30).map((p, i) => (
              <p key={`a${i}`} className="diff add">
                + {p}
              </p>
            ))}
            {diff.removed.slice(0, 30).map((p, i) => (
              <p key={`r${i}`} className="diff del">
                − {p}
              </p>
            ))}
          </details>
        </div>
      )}

      <div className="meta-row">
        <span>
          {unchanged ? 'Unchanged since ' : 'Analyzed '}
          {timeAgo(analysis.analyzedAt)} · {analysis.model}
          {analysis.parts > 1 ? ` · ${analysis.parts} parts` : ''}
        </span>
        <span className="meta-actions">
          <button className="link" onClick={onRecheck}>
            Re-analyze
          </button>
          <button className="link" onClick={() => exportCard(record)}>
            Share card
          </button>
        </span>
      </div>

      {remote && (
        <div className="callout subtle">
          Analyzed from a link.{' '}
          <a href={record.url} target="_blank" rel="noreferrer">
            Open the policy
          </a>{' '}
          to jump to quotes.
        </div>
      )}

      <div className="filters" role="tablist" aria-label="Filter findings">
        {(
          [
            ['all', `All ${analysis.findings.length}`],
            ['concerns', `Concerns ${counts.high + counts.medium + counts.low}`],
            ['good', `In your favor ${counts.good}`],
            ...(counts.new ? [['new', `New ${counts.new}`]] : []),
          ] as [typeof filter, string][]
        ).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>

      <ol className="findings">
        {shown.map((f) => (
          <FindingCard key={f.id} f={f} active={active === f.id} missing={missing.has(f.id)} canJump={!!tabId && f.verified} onJump={() => jump(f)} />
        ))}
        {shown.length === 0 && <li className="empty">Nothing here.</li>}
      </ol>

      <AskBox record={record} doc={doc} settings={settings} tabId={tabId} />
    </section>
  );
}

function FindingCard({ f, active, missing, canJump, onJump }: { f: Finding; active: boolean; missing: boolean; canJump: boolean; onJump: () => void }) {
  return (
    <li className={`finding ${f.severity} ${active ? 'active' : ''}`}>
      <div className="finding-head">
        <span className={`sev ${f.severity}`} aria-label={f.severity} />
        <h3>{f.title}</h3>
        {f.isNew && <span className="tag new">New</span>}
      </div>
      <div className="finding-cat">{CATEGORIES[f.category as Category] ?? 'Other'}</div>
      <p>{f.explanation}</p>
      {f.quote && (
        <button className={`quote ${canJump ? '' : 'static'}`} onClick={onJump} disabled={!canJump} title={canJump ? 'Show this on the page' : undefined}>
          “{f.quote}”
          {canJump && <span className="quote-cta">{active ? 'Hide' : 'Show on page'} ↗</span>}
        </button>
      )}
      {(!f.verified || missing) && (
        <div className="unverified" title="ClearTerms couldn't find this exact text in the document. Treat this finding with caution.">
          {f.verified ? 'Quote not found on the page (it may be inside a collapsed section).' : "Couldn't verify this quote in the document."}
        </div>
      )}
      {f.action && (
        <div className="action">
          <b>What you can do:</b> {f.action}
        </div>
      )}
    </li>
  );
}

function AskBox({ record, doc, settings, tabId }: { record: DocRecord; doc?: PageDoc; settings: Settings; tabId?: number }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<(Answer & { q: string })[]>([]);
  const [error, setError] = useState<string | null>(null);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    const question = q.trim();
    if (!question || busy) return;
    setBusy(true);
    setError(null);
    try {
      const engine = await getEngine(settings);
      const d: PageDoc = doc ?? { url: record.url, title: record.title, paragraphs: record.paragraphs, looksLegal: true };
      const a = await askDoc(question, d, engine);
      setAnswers((prev) => [{ ...a, q: question }, ...prev]);
      setQ('');
    } catch (err) {
      setError(err instanceof EngineError && err.hint ? `${err.message} ${err.hint}` : (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ask">
      <h2>Ask this policy</h2>
      <form onSubmit={ask}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Can they sell my photos?" aria-label="Question about this policy" disabled={busy} />
        <button className="btn primary" disabled={busy || !q.trim()}>
          {busy ? '…' : 'Ask'}
        </button>
      </form>
      {error && <div className="callout error">{error}</div>}
      {answers.map((a, i) => (
        <div className="answer" key={i}>
          <div className="answer-q">{a.q}</div>
          <p>{a.answer}</p>
          {a.quote && (
            <button className="quote" disabled={!tabId} onClick={() => tabId && highlightQuote(tabId, a.quote)}>
              “{a.quote}”{!a.verified && <span className="unverified inline"> (unverified)</span>}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
