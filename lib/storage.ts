import type { Analysis, EngineId } from './types';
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
}

export const DEFAULT_SETTINGS: Settings = {
  engine: 'nano',
  geminiKey: '',
  geminiModel: GEMINI_DEFAULT,
  claudeKey: '',
  claudeModel: CLAUDE_DEFAULT,
  signupBadges: false,
};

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

const MAX_DOCS = 300;
const docKey = (url: string) => `doc:${canonicalUrl(url)}`;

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
