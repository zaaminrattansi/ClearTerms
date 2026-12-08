/**
 * Opt-in auto-detect. Registered at runtime by the background script only when the user
 * turns on "Auto-detect Terms and Privacy pages" and grants access to all sites.
 *
 * On each page it runs one cheap check ("is this a Terms of Service / Privacy Policy?").
 * Ordinary pages: nothing happens and nothing is sent anywhere. Policy pages: the
 * background script gets the page text so it can badge the toolbar icon (and, with the
 * free on-device engine, grade it), and a small dismissable prompt appears in the corner.
 */
import { extractPageInPage } from '@/lib/page';
import { getMutedHosts, muteHost } from '@/lib/storage';
import type { ChipState } from '@/lib/autodetect';
import type { Grade } from '@/lib/types';

const MIN_CHARS = 1500;

export default defineContentScript({
  registration: 'runtime',
  matches: ['<all_urls>'],
  main() {
    if (window.top !== window) return; // top frame only
    let chip: ReturnType<typeof makeChip> | null = null;
    let currentUrl = '';
    let detectedUrl = '';
    let attempts = 0;
    const MAX_ATTEMPTS = 6; // per URL, so a busy non-policy page isn't re-scanned forever

    async function check() {
      if (location.href !== currentUrl) {
        // Single-page apps change URL without reloading: start over for the new page.
        currentUrl = location.href;
        attempts = 0;
        chip?.set({ kind: 'hidden' });
      }
      if (detectedUrl === currentUrl || attempts >= MAX_ATTEMPTS) return;
      attempts++;
      const doc = extractPageInPage();
      const chars = doc.paragraphs.join(' ').length;
      // Not a policy (yet): policy text often renders late, so the observer below retries.
      if (!doc.looksLegal || chars < MIN_CHARS) return;
      detectedUrl = currentUrl;
      const host = location.hostname.replace(/^www\./, '');
      const muted = (await getMutedHosts()).includes(host);
      if (!muted) {
        chip ??= makeChip(host);
        chip.set({ kind: 'detected' });
      }
      chrome.runtime.sendMessage({ type: 'policy-detected', doc });
    }

    // The background script reports progress and the grade back to this tab.
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type === 'chip-state' && chip) chip.set(msg.state as ChipState);
    });

    check();
    // Policy pages often render late, and single-page apps change URL in place:
    // look again once the page settles after each burst of changes.
    let timer = 0;
    new MutationObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(check, 800);
    }).observe(document.documentElement, { childList: true, subtree: true });
  },
});

const GRADE_COLOR: Record<Grade, string> = { A: '#1f9d55', B: '#5aa02c', C: '#c58a00', D: '#d9632b', F: '#c53030' };

function makeChip(host: string) {
  const el = document.createElement('clearterms-prompt');
  const root = el.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
      :host { all: initial; }
      .box { position: fixed; right: 16px; bottom: 16px; z-index: 2147483646; display: flex; align-items: center; gap: 10px;
        max-width: 340px; padding: 10px 10px 10px 12px; border-radius: 12px; background: #1b2430; color: #f2f4f7;
        font: 500 13px/1.35 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
        box-shadow: 0 6px 24px rgba(0,0,0,.25); transform: translateY(8px); opacity: 0; transition: opacity .2s, transform .2s; }
      .box.show { opacity: 1; transform: none; }
      @media (prefers-reduced-motion: reduce) { .box { transition: none; } }
      .grade { flex: none; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; font-weight: 800; font-size: 15px; color: #fff; background: #3b4a5a; }
      .text { flex: 1; min-width: 0; }
      .sub { display: block; color: #a9b4c0; font-size: 11.5px; margin-top: 2px; }
      .sub button { all: unset; cursor: pointer; text-decoration: underline; }
      .go { all: unset; cursor: pointer; flex: none; background: #8db6e3; color: #0f1a26; font-weight: 700; padding: 6px 10px; border-radius: 8px; }
      .go:focus-visible, .x:focus-visible, .sub button:focus-visible { outline: 2px solid #8db6e3; outline-offset: 2px; }
      .x { all: unset; cursor: pointer; flex: none; color: #a9b4c0; font-size: 18px; line-height: 1; padding: 2px 4px; }
    </style>
    <div class="box" role="dialog" aria-label="ClearTerms">
      <span class="grade" aria-hidden="true">?</span>
      <span class="text"><span class="msg"></span><span class="sub">ClearTerms · <button class="mute">Not on ${host}</button></span></span>
      <button class="go">Summarize</button>
      <button class="x" aria-label="Dismiss">×</button>
    </div>`;
  const box = root.querySelector<HTMLElement>('.box')!;
  const badge = root.querySelector<HTMLElement>('.grade')!;
  const msg = root.querySelector<HTMLElement>('.msg')!;
  const go = root.querySelector<HTMLButtonElement>('.go')!;
  const isPrivacy = /privacy|data policy|cookie/i.test(location.href + ' ' + document.title);
  const these = isPrivacy ? 'this Privacy Policy' : 'these Terms';
  let dismissed = false;

  root.querySelector('.x')!.addEventListener('click', () => {
    dismissed = true;
    el.remove();
  });
  root.querySelector('.mute')!.addEventListener('click', () => {
    dismissed = true;
    muteHost(host);
    el.remove();
  });
  go.addEventListener('click', () => {
    // A click is a user gesture, which Chrome requires before it will open the side panel.
    chrome.runtime.sendMessage({ type: 'open-panel-for-tab' });
  });

  return {
    set(state: ChipState) {
      if (dismissed) return;
      if (state.kind === 'hidden') {
        el.remove();
        return;
      }
      if (!el.isConnected) {
        document.documentElement.appendChild(el);
        requestAnimationFrame(() => box.classList.add('show'));
      }
      if (state.kind === 'detected') {
        badge.textContent = '?';
        badge.style.background = '#3b4a5a';
        msg.textContent = isPrivacy ? 'This looks like a Privacy Policy.' : 'These look like Terms of Service.';
        go.textContent = 'Summarize';
      } else if (state.kind === 'analyzing') {
        badge.textContent = '…';
        msg.textContent = `Reading ${these}…`;
        go.textContent = 'Open';
      } else {
        badge.textContent = state.grade;
        badge.style.background = GRADE_COLOR[state.grade];
        msg.textContent = state.serious ? `${state.serious} serious clause${state.serious === 1 ? '' : 's'} in ${these}.` : `No serious clauses found in ${these}.`;
        go.textContent = 'See why';
      }
    },
  };
}
