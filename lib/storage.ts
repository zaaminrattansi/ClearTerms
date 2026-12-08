import type { Analysis, EngineId, PageDoc } from './types';
import { canonicalUrl } from './text';
import { CLAUDE_DEFAULT, GEMINI_DEFAULT } from './engines/models';

export interface Settings {
  engine: EngineId;
  geminiKey: string;
  geminiModel: string;
  claudeKey: string;
  claudeModel: string;
  /** Opt-in: show a grade badge next to "I agree to the Terms" links on sign-up forms. */
  signupBadges: boolean;
  /** Opt-in: notice Terms / Privacy pages as you browse (toolbar badge + small in-page prompt). */
  autoDetect: boolean;
  /** With auto-detect on and the free on-device engine selected, analyze detected pages in the background. */
  autoAnalyze: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  engine: 'nano',
  geminiKey: '',
  geminiModel: GEMINI_DEFAULT,
  claudeKey: '',
  claudeModel: CLAUDE_DEFAULT,
  signupBadges: false,
  autoDetect: false,
  autoAnalyze: true,
};

/** Sites where the user said "don't show the prompt here". */
export async function getMutedHosts(): Promise<string[]> {
  const { mutedHosts } = (await chrome.storage.local.get('mutedHosts')) as { mutedHosts?: string[] };
  return mutedHosts ?? [];
}

export async function muteHost(host: string): Promise<void> {
  const hosts = new Set(await getMutedHosts());
  hosts.add(host);
  await chrome.storage.local.set({ mutedHosts: [...hosts] });
}

export async function getSettings(): Promise<Settings> {
  const { settings } = (await chrome.storage.local.get('settings')) as { settings?: Partial<Settings> };
  return { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ settings: next });
  return next;
}

/** Everything we remember about one policy URL. */
export interface DocRecord {
  url: string;
  title: string;
  host: string;
  hash: string;
  paragraphs: string[];
  analysis: Analysis;
  /** Earlier analyses, newest first, so the history view can show how a policy changed. */
  previous?: { hash: string; analyzedAt: number; grade: Analysis['grade']; score: number }[];
}

/** Build the record for a fresh analysis, carrying the previous one into its history. */
export function makeRecord(doc: PageDoc, docHash: string, analysis: Analysis, prev?: DocRecord): DocRecord {
  return {
    url: canonicalUrl(doc.url),
    title: doc.title,
    host: new URL(doc.url).hostname.replace(/^www\./, ''),
    hash: docHash,
    paragraphs: doc.paragraphs,
    analysis,
    previous: prev
      ? [{ hash: prev.hash, analyzedAt: prev.analysis.analyzedAt, grade: prev.analysis.grade, score: prev.analysis.score }, ...(prev.previous ?? [])].slice(0, 10)
      : undefined,
  };
}

const MAX_DOCS = 300;
export const docKey = (url: string) => `doc:${canonicalUrl(url)}`;

export async function getDoc(url: string): Promise<DocRecord | undefined> {
  const key = docKey(url);
  const got = await chrome.storage.local.get(key);
  return got[key] as DocRecord | undefined;
}

export async function putDoc(rec: DocRecord): Promise<void> {
  await chrome.storage.local.set({ [docKey(rec.url)]: rec });
  const all = await listDocs();
  if (all.length > MAX_DOCS) {
    const stale = all.slice(MAX_DOCS).map((d) => docKey(d.url));
    await chrome.storage.local.remove(stale);
  }
}

export async function deleteDoc(url: string): Promise<void> {
  await chrome.storage.local.remove(docKey(url));
}

/** All remembered policies, most recently analyzed first. */
export async function listDocs(): Promise<DocRecord[]> {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all)
    .filter(([k]) => k.startsWith('doc:'))
    .map(([, v]) => v as DocRecord)
    .sort((a, b) => b.analysis.analyzedAt - a.analysis.analyzedAt);
}
