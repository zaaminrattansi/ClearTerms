import { useEffect, useState } from 'react';
import { deleteDoc, listDocs, type DocRecord } from '@/lib/storage';
import { CATEGORIES, type Category, type Severity } from '@/lib/types';
import { GradeBadge, timeAgo } from './bits';

export function HistoryView() {
  const [docs, setDocs] = useState<DocRecord[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);

  const load = () => listDocs().then(setDocs);
  useEffect(() => {
    load();
  }, []);

  if (!docs) return null;

  if (comparing && picked.length === 2) {
    const [a, b] = picked.map((u) => docs.find((d) => d.url === u)!);
    return <Compare a={a} b={b} onBack={() => setComparing(false)} />;
  }

  const toggle = (url: string) => setPicked((p) => (p.includes(url) ? p.filter((u) => u !== url) : [...p, url].slice(-2)));

  return (
    <section className="history">
      {docs.length === 0 ? (
        <div className="empty-state">
          <p>No policies yet.</p>
          <p className="muted">Policies you analyze appear here, and ClearTerms flags them when they change.</p>
        </div>
      ) : (
        <>
          <div className="history-bar">
            <span className="muted">{picked.length === 2 ? 'Ready to compare' : 'Pick two to compare'}</span>
            <button className="btn small" disabled={picked.length !== 2} onClick={() => setComparing(true)}>
              Compare
            </button>
          </div>
          <ul className="doc-list">
            {docs.map((d) => {
              const prev = d.previous?.[0];
              return (
                <li key={d.url} className={picked.includes(d.url) ? 'picked' : ''}>
                  <label>
                    <input type="checkbox" checked={picked.includes(d.url)} onChange={() => toggle(d.url)} />
                    <GradeBadge grade={d.analysis.grade} size="sm" />
                    <span className="doc-text">
                      <span className="doc-host">{d.host}</span>
                      <span className="doc-title">{d.title}</span>
                      <span className="doc-when">
                        {timeAgo(d.analysis.analyzedAt)}
                        {prev && <span className="changed"> · changed{prev.grade !== d.analysis.grade ? ` (was ${prev.grade})` : ''}</span>}
                      </span>
                    </span>
                  </label>
                  <span className="doc-actions">
                    <a href={d.url} target="_blank" rel="noreferrer" title="Open policy" aria-label={`Open ${d.host} policy`}>
                      ↗
                    </a>
                    <button
                      className="link danger"
                      title="Forget this policy"
                      aria-label={`Forget ${d.host}`}
                      onClick={async () => {
                        await deleteDoc(d.url);
                        setPicked((p) => p.filter((u) => u !== d.url));
                        load();
                      }}
                    >
                      ×
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

const RANK: Record<Severity, number> = { high: 3, medium: 2, low: 1, good: 0 };
const LABEL: Record<Severity, string> = { high: 'Serious', medium: 'Notable', low: 'Minor', good: 'In your favor' };

function worstByCategory(d: DocRecord): Map<Category, Severity> {
  const m = new Map<Category, Severity>();
  for (const f of d.analysis.findings) {
    const cur = m.get(f.category);
    if (!cur || RANK[f.severity] > RANK[cur]) m.set(f.category, f.severity);
  }
  return m;
}

function Compare({ a, b, onBack }: { a: DocRecord; b: DocRecord; onBack: () => void }) {
  const wa = worstByCategory(a);
  const wb = worstByCategory(b);
  const cats = (Object.keys(CATEGORIES) as Category[]).filter((c) => wa.has(c) || wb.has(c));

  return (
    <section className="compare">
      <button className="link" onClick={onBack}>
        ← History
      </button>
      <table>
        <thead>
          <tr>
            <th />
            {[a, b].map((d) => (
              <th key={d.url}>
                <GradeBadge grade={d.analysis.grade} size="sm" /> <span>{d.host}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cats.map((c) => (
            <tr key={c}>
              <th scope="row">{CATEGORIES[c]}</th>
              {[wa, wb].map((w, i) => {
                const s = w.get(c);
                return <td key={i}>{s ? <span className={`pill ${s}`}>{LABEL[s]}</span> : <span className="muted">Not mentioned</span>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
