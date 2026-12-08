import { useCallback, useEffect, useRef, useState } from 'react';
import { analyzeDoc } from '@/lib/analyze';
import { getEngine, EngineError } from '@/lib/engines';
import { docKey, getDoc, makeRecord, putDoc, type DocRecord } from '@/lib/storage';
import { activeTab, extractTab, extractTabQuietly, fetchDoc, isReadable } from '@/lib/tab';
import { canonicalUrl, diffParagraphs, hash, type DocDiff } from '@/lib/text';
import type { PageDoc } from '@/lib/types';
import { engineLabel, useSettings } from '../useSettings';
import { Report } from './Report';

type State =
  | { kind: 'idle' }
  | { kind: 'working'; message: string }
  | { kind: 'error'; message: string; hint?: string }
  | { kind: 'report'; record: DocRecord; doc?: PageDoc; diff?: DocDiff; unchanged?: boolean; remote?: boolean; stale?: DocDiff };

interface TabInfo {
  id?: number;
  url?: string;
  title?: string;
}

const MIN_CHARS = 400;

export function PageView({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { settings, loaded } = useSettings();
  const [tab, setTab] = useState<TabInfo>({});
  const [state, setState] = useState<State>({ kind: 'idle' });
  const abort = useRef<AbortController | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  // Track the active tab and show what we already know about it.
  const refreshTab = useCallback(async () => {
    const t = await activeTab();
    const info = { id: t?.id, url: t?.url, title: t?.title };
    setTab((prev) => {
      if (prev.url && info.url && canonicalUrl(prev.url) === canonicalUrl(info.url) && prev.id === info.id) return { ...prev, ...info };
      if (stateRef.current.kind !== 'working') {
        // New page: show the saved report if we have one, otherwise the idle screen.
        setState({ kind: 'idle' });
        if (info.url) {
          getDoc(info.url).then(async (rec) => {
            if (!rec || stateRef.current.kind !== 'idle') return;
            setState({ kind: 'report', record: rec });
            // Quietly check whether the policy changed since we analyzed it.
            const t = await activeTab();
            const doc = t ? await extractTabQuietly(t) : null;
            if (!doc || hash(doc.paragraphs.join('\n')) === rec.hash) return;
            const stale = diffParagraphs(rec.paragraphs, doc.paragraphs);
            if (!stale.added.length && !stale.removed.length) return;
            setState((s) => (s.kind === 'report' && s.record.url === rec.url ? { ...s, doc, stale } : s));
          });
        }
      }
      return info;
    });
  }, []);

  useEffect(() => {
    refreshTab();
    const onActivated = () => refreshTab();
    const onUpdated = (_id: number, change: { url?: string; status?: string; title?: string }) => {
      if (change.url || change.status === 'complete' || change.title) refreshTab();
    };
    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.windows.onFocusChanged.addListener(onActivated);
    return () => {
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.windows.onFocusChanged.removeListener(onActivated);
    };
  }, [refreshTab]);

  const run = useCallback(
    async (getDocFn: () => Promise<PageDoc>, opts: { force?: boolean; remote?: boolean } = {}) => {
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      setState({ kind: 'working', message: 'Reading the page…' });
      try {
        const doc = await getDocFn();
        const chars = doc.paragraphs.join(' ').length;
        if (chars < MIN_CHARS) {
          setState({ kind: 'error', message: "There isn't enough text on this page to analyze.", hint: 'Open the full Terms or Privacy Policy page and try again.' });
          return;
        }
        const h = hash(doc.paragraphs.join('\n'));
        const prev = await getDoc(doc.url);
        if (prev && prev.hash === h && !opts.force) {
          setState({ kind: 'report', record: prev, doc, unchanged: true, remote: opts.remote });
          return;
        }
        const diff = prev && prev.hash !== h ? diffParagraphs(prev.paragraphs, doc.paragraphs) : undefined;
        const engine = await getEngine(settings, (m) => setState({ kind: 'working', message: m }));
        const analysis = await analyzeDoc(doc, engine, {
          signal: ctrl.signal,
          addedParagraphs: diff?.added,
          onProgress: (m) => setState({ kind: 'working', message: m }),
        });
        const record = makeRecord(doc, h, analysis, prev);
        await putDoc(record);
        setState({ kind: 'report', record, doc, diff: diff && (diff.added.length || diff.removed.length) ? diff : undefined, remote: opts.remote });
      } catch (e) {
        if (ctrl.signal.aborted) {
          setState({ kind: 'idle' });
          return;
        }
        console.error(e);
        const err = e as Error;
        setState({ kind: 'error', message: err.message || String(e), hint: e instanceof EngineError ? e.hint : undefined });
      }
    },
    [settings],
  );

  const analyzeTab = useCallback(
    async (force = false) => {
      const t = await activeTab();
      if (!t) return;
      run(() => extractTab(t), { force });
    },
    [run],
  );

  // A sign-up badge (mode "fetch") or the auto-detect prompt (mode "tab") asked for an analysis.
  useEffect(() => {
    if (!loaded) return;
    const take = async () => {
      const { pendingPolicy } = (await chrome.storage.session.get('pendingPolicy')) as { pendingPolicy?: { url: string; at: number; mode?: 'fetch' | 'tab' } };
      if (!pendingPolicy || Date.now() - pendingPolicy.at > 60_000) return;
      await chrome.storage.session.remove('pendingPolicy');
      if (pendingPolicy.mode === 'tab') {
        // The page may already be graded (in the background, or earlier): show that instead.
        const saved = await getDoc(pendingPolicy.url);
        if (saved) setState({ kind: 'report', record: saved });
        else analyzeTab(false);
        return;
      }
      run(() => fetchDoc(pendingPolicy.url), { remote: true });
    };
    take();
    const onChange = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes.pendingPolicy?.newValue) take();
    };
    chrome.storage.session.onChanged.addListener(onChange);
    return () => chrome.storage.session.onChanged.removeListener(onChange);
  }, [loaded, run, analyzeTab]);

  // The background script may finish grading this tab's policy while the panel is open.
  useEffect(() => {
    if (!tab.url) return;
    const key = docKey(tab.url);
    const onChange = (changes: Record<string, chrome.storage.StorageChange>) => {
      const rec = changes[key]?.newValue as DocRecord | undefined;
      if (rec && stateRef.current.kind === 'idle') setState({ kind: 'report', record: rec });
    };
    chrome.storage.local.onChanged.addListener(onChange);
    return () => chrome.storage.local.onChanged.removeListener(onChange);
  }, [tab.url]);

  const readable = isReadable(tab.url);
  const host = tab.url && readable ? new URL(tab.url).hostname.replace(/^www\./, '') : '';

  if (state.kind === 'report') {
    return (
      <Report
        record={state.record}
        doc={state.doc}
        diff={state.diff}
        unchanged={state.unchanged}
        stale={state.stale}
        remote={state.remote}
        tabId={state.remote ? undefined : tab.id}
        settings={settings}
        onRecheck={() => (state.remote ? run(() => fetchDoc(state.record.url), { force: true, remote: true }) : analyzeTab(true))}
      />
    );
  }

  return (
    <section className="page-idle">
      <div className="page-meta">
        <div className="page-host">{host || 'No page'}</div>
        <div className="page-title">{readable ? tab.title : "ClearTerms can't read browser or extension pages."}</div>
      </div>

      {state.kind === 'working' ? (
        <div className="working" role="status" aria-live="polite">
          <div className="spinner" aria-hidden="true" />
          <p>{state.message}</p>
          <button className="btn ghost small" onClick={() => abort.current?.abort()}>
            Cancel
          </button>
        </div>
      ) : (
        <>
          <button className="btn primary big" disabled={!readable} onClick={() => analyzeTab(false)}>
            Analyze this page
          </button>
          <button className="engine-chip" onClick={onOpenSettings} title="Change the AI engine">
            <span className={`dot ${settings.engine}`} /> {engineLabel(settings)}
          </button>
        </>
      )}

      {state.kind === 'error' && (
        <div className="callout error" role="alert">
          <strong>{state.message}</strong>
          {state.hint && <p>{state.hint}</p>}
          {state.hint?.includes('Settings') && (
            <button className="btn ghost small" onClick={onOpenSettings}>
              Open settings
            </button>
          )}
        </div>
      )}

      {state.kind === 'idle' && (
        <ul className="how">
          <li>
            <b>Every claim is checked.</b> Each finding quotes the policy. Click the quote to jump to it on the page.
          </li>
          <li>
            <b>Change tracking.</b> Come back later and ClearTerms tells you what changed.
          </li>
          <li>
            <b>Private by default.</b> The on-device engine never sends the page anywhere.
          </li>
        </ul>
      )}
    </section>
  );
}
