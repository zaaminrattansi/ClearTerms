import { onPolicyDetected, onRecordSaved } from '@/lib/autodetect';
import { getSettings, type DocRecord } from '@/lib/storage';
import type { PageDoc } from '@/lib/types';

const SCRIPTS = {
  signup: { id: 'clearterms-signup', file: 'content-scripts/signup.js' },
  detect: { id: 'clearterms-detect', file: 'content-scripts/detect.js' },
} as const;

export default defineBackground(() => {
  // Clicking the toolbar icon opens the side panel (and grants activeTab for that page).
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

  chrome.runtime.onInstalled.addListener(syncScripts);
  chrome.runtime.onStartup.addListener(syncScripts);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (changes.settings) syncScripts();
    if (area !== 'local') return;
    for (const [key, change] of Object.entries(changes)) {
      if (key.startsWith('doc:') && change.newValue) onRecordSaved(change.newValue as DocRecord);
    }
  });
  chrome.permissions.onRemoved.addListener(syncScripts);

  // A new page in a tab: its old badge no longer applies.
  chrome.tabs.onUpdated.addListener((tabId, change) => {
    if (change.url) chrome.action.setBadgeText({ tabId, text: '' });
  });

  chrome.runtime.onMessage.addListener((msg, sender) => {
    const tabId = sender.tab?.id;
    if (!tabId) return;

    // A sign-up badge was clicked: open the panel and have it analyze the linked policy.
    if (msg?.type === 'open-policy' && typeof msg.url === 'string') {
      chrome.storage.session.set({ pendingPolicy: { url: msg.url, tabId, mode: 'fetch', at: Date.now() } });
      chrome.sidePanel.open({ tabId }).catch(console.error);
    }

    // The in-page prompt was clicked: open the panel on this tab.
    if (msg?.type === 'open-panel-for-tab') {
      chrome.storage.session.set({ pendingPolicy: { url: sender.tab?.url ?? '', tabId, mode: 'tab', at: Date.now() } });
      chrome.sidePanel.open({ tabId }).catch(console.error);
    }

    // The detector found a Terms / Privacy page.
    if (msg?.type === 'policy-detected' && msg.doc) onPolicyDetected(tabId, msg.doc as PageDoc);
  });
});

/** Register or unregister the opt-in page scripts to match settings and permissions. */
async function syncScripts() {
  const settings = await getSettings();
  const hasAllSites = await chrome.permissions.contains({ origins: ['<all_urls>'] });
  const want = { signup: settings.signupBadges && hasAllSites, detect: settings.autoDetect && hasAllSites };
  for (const key of Object.keys(SCRIPTS) as (keyof typeof SCRIPTS)[]) {
    const { id, file } = SCRIPTS[key];
    const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
    if (want[key] && registered.length === 0) {
      await chrome.scripting.registerContentScripts([{ id, matches: ['<all_urls>'], js: [file], runAt: 'document_idle', persistAcrossSessions: true }]);
    } else if (!want[key] && registered.length > 0) {
      await chrome.scripting.unregisterContentScripts({ ids: [id] });
    }
  }
}
