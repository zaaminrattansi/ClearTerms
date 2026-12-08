/**
 * What happens when the opt-in detector finds a Terms / Privacy page in a tab.
 * Runs in the background service worker (and in the dev harness).
 */
import { analyzeDoc } from './analyze';
import { nanoEngine, nanoStatus } from './engines/nano';
import { getDoc, getSettings, makeRecord, putDoc, type DocRecord } from './storage';
import { canonicalUrl, hash } from './text';
import type { Grade, PageDoc } from './types';

export type ChipState =
  | { kind: 'detected' }
  | { kind: 'analyzing' }
  | { kind: 'graded'; grade: Grade; serious: number }
  | { kind: 'hidden' };

const GRADE_COLOR: Record<Grade, string> = { A: '#1f9d55', B: '#5aa02c', C: '#c58a00', D: '#d9632b', F: '#c53030' };

function setChip(tabId: number, state: ChipState) {
  chrome.tabs.sendMessage(tabId, { type: 'chip-state', state }).catch(() => undefined);
}

function showGrade(tabId: number, grade: Grade, serious: number) {
  chrome.action.setBadgeText({ tabId, text: grade });
  chrome.action.setBadgeBackgroundColor({ tabId, color: GRADE_COLOR[grade] });
  chrome.action.setBadgeTextColor?.({ tabId, color: '#ffffff' });
  chrome.action.setTitle({ tabId, title: `ClearTerms: grade ${grade}${serious ? `, ${serious} serious clause${serious === 1 ? '' : 's'}` : ''}` });
  setChip(tabId, { kind: 'graded', grade, serious });
}

const inFlight = new Set<string>();

export async function onPolicyDetected(tabId: number, doc: PageDoc) {
  const h = hash(doc.paragraphs.join('\n'));
  const prev = await getDoc(doc.url);

  // Seen this exact text before: show the saved grade straight away.
  if (prev && prev.hash === h) {
    showGrade(tabId, prev.analysis.grade, prev.analysis.findings.filter((f) => f.severity === 'high').length);
    return;
  }

  chrome.action.setBadgeText({ tabId, text: '?' });
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#3b4a5a' });
  chrome.action.setTitle({ tabId, title: prev ? 'ClearTerms: this policy changed since you last checked' : 'ClearTerms: this looks like a policy page. Click to summarize.' });

  // Background grading only with the free, private on-device engine, never a paid API.
  const settings = await getSettings();
  if (!settings.autoAnalyze || settings.engine !== 'nano') return;
  // Chrome doesn't document whether the on-device model is reachable from an extension
  // service worker. If it isn't, or the model isn't downloaded yet, stop at the "?" badge.
  if ((await nanoStatus()) !== 'available') return;
  if (inFlight.has(h)) return;
  inFlight.add(h);
  setChip(tabId, { kind: 'analyzing' });
  chrome.action.setBadgeText({ tabId, text: '…' });
  try {
    const engine = await nanoEngine();
    const analysis = await analyzeDoc(doc, engine);
    await putDoc(makeRecord(doc, h, analysis, prev));
    showGrade(tabId, analysis.grade, analysis.findings.filter((f) => f.severity === 'high').length);
  } catch (e) {
    console.warn('ClearTerms background analysis failed', e);
    chrome.action.setBadgeText({ tabId, text: '?' });
    setChip(tabId, { kind: 'detected' });
  } finally {
    inFlight.delete(h);
  }
}


/**
 * A policy was analyzed somewhere (side panel or background): update the badge and the
 * in-page prompt on every open tab showing that policy.
 */
export async function onRecordSaved(rec: DocRecord) {
  const tabs = await chrome.tabs.query({});
  const serious = rec.analysis.findings.filter((f) => f.severity === 'high').length;
  for (const t of tabs) {
    if (t.id && t.url && canonicalUrl(t.url) === rec.url) showGrade(t.id, rec.analysis.grade, serious);
  }
}
