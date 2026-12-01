import { getSettings } from '@/lib/storage';

const SIGNUP_SCRIPT_ID = 'clearterms-signup';

export default defineBackground(() => {
  // Clicking the toolbar icon opens the side panel (and grants activeTab for that page).
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

  chrome.runtime.onInstalled.addListener(syncSignupScript);
  chrome.runtime.onStartup.addListener(syncSignupScript);
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.settings) syncSignupScript();
  });
  chrome.permissions.onRemoved.addListener(syncSignupScript);

  // A sign-up badge was clicked: open the panel and have it analyze the linked policy.
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (msg?.type === 'open-policy' && sender.tab?.id && typeof msg.url === 'string') {
      chrome.storage.session.set({ pendingPolicy: { url: msg.url, tabId: sender.tab.id, at: Date.now() } });
      chrome.sidePanel.open({ tabId: sender.tab.id }).catch(console.error);
    }
  });
});

/** Register or unregister the opt-in sign-up badge script to match settings and permissions. */
async function syncSignupScript() {
  const { signupBadges } = await getSettings();
  const hasAllSites = await chrome.permissions.contains({ origins: ['<all_urls>'] });
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [SIGNUP_SCRIPT_ID] });
  const want = signupBadges && hasAllSites;
  if (want && registered.length === 0) {
    await chrome.scripting.registerContentScripts([
      {
        id: SIGNUP_SCRIPT_ID,
        matches: ['<all_urls>'],
        js: ['content-scripts/signup.js'],
        runAt: 'document_idle',
        persistAcrossSessions: true,
      },
    ]);
  } else if (!want && registered.length > 0) {
    await chrome.scripting.unregisterContentScripts({ ids: [SIGNUP_SCRIPT_ID] });
  }
}
