import { clearHighlightInPage, extractFromHtml, extractPageInPage, highlightInPage } from './page';
import type { PageDoc } from './types';

export async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

export function isReadable(url?: string): boolean {
  return !!url && /^https?:/.test(url) && !/^https:\/\/chromewebstore\.google\.com/.test(url);
}

function originPattern(url: string): string {
  const u = new URL(url);
  return `${u.protocol}//${u.host}/*`;
}

/**
 * Make sure we may script this tab. Clicking the toolbar icon grants activeTab;
 * if the panel stayed open while the user switched tabs, ask for this one site.
 * Must be called from a user gesture (a button click).
 */
export async function ensureAccess(url: string): Promise<boolean> {
  const origins = [originPattern(url)];
  if (await chrome.permissions.contains({ origins })) return true;
  return chrome.permissions.request({ origins });
}

async function run<T>(tabId: number, func: (...args: never[]) => T, args: unknown[] = []): Promise<T> {
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: func as () => T, args: args as [] });
  return res?.result as T;
}

export async function extractTab(tab: chrome.tabs.Tab): Promise<PageDoc> {
  if (!tab.id || !isReadable(tab.url)) throw new Error("ClearTerms can't read this kind of page.");
  try {
    return await run(tab.id, extractPageInPage);
  } catch {
    // activeTab may have lapsed (panel left open across navigations): ask for this site.
    if (!(await ensureAccess(tab.url!))) throw new Error('ClearTerms needs permission to read this page.');
    return run(tab.id, extractPageInPage);
  }
}

/** Read the tab without prompting for permission; null if we can't right now. */
export async function extractTabQuietly(tab: chrome.tabs.Tab): Promise<PageDoc | null> {
  if (!tab.id || !isReadable(tab.url)) return null;
  try {
    return await run(tab.id, extractPageInPage);
  } catch {
    return null;
  }
}

export async function highlightQuote(tabId: number, quote: string): Promise<boolean> {
  try {
    return await run(tabId, highlightInPage, [quote]);
  } catch {
    return false;
  }
}

export async function clearHighlight(tabId: number): Promise<void> {
  await run(tabId, clearHighlightInPage).catch(() => undefined);
}

/** Fetch a policy we have not opened (e.g. linked from a sign-up form) and extract it. */
export async function fetchDoc(url: string): Promise<PageDoc> {
  if (!(await ensureAccess(url))) throw new Error('ClearTerms needs permission to fetch that page.');
  const res = await fetch(url, { credentials: 'omit' });
  if (!res.ok) throw new Error(`Couldn't load the policy (HTTP ${res.status}).`);
  return extractFromHtml(await res.text(), res.url || url);
}
