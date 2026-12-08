/**
 * Just enough of the chrome.* API (and Chrome's LanguageModel) to run the real side
 * panel in a normal browser tab. The "page" is the policy rendered next to the panel.
 */
import { FIXTURE_TITLE, FIXTURE_URL } from './fixture';

type Listener = (...args: unknown[]) => void;
const event = () => {
  const ls = new Set<Listener>();
  return {
    addListener: (l: Listener) => ls.add(l),
    removeListener: (l: Listener) => ls.delete(l),
    fire: (...a: unknown[]) => ls.forEach((l) => l(...a)),
  };
};

function area() {
  const data: Record<string, unknown> = {};
  const onChanged = event();
  return {
    data,
    onChanged,
    async get(keys: string | string[] | null) {
      if (keys === null) return structuredClone(data);
      const ks = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(ks.filter((k) => k in data).map((k) => [k, structuredClone(data[k])]));
    },
    async set(items: Record<string, unknown>) {
      const changes: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(items)) {
        changes[k] = { oldValue: data[k], newValue: structuredClone(v) };
        data[k] = structuredClone(v);
      }
      onChanged.fire(changes);
    },
    async remove(keys: string | string[]) {
      for (const k of Array.isArray(keys) ? keys : [keys]) delete data[k];
    },
  };
}

const local = area();
const session = area();

export function installFakeChrome(opts: { mode?: string }) {
  const tab = { id: 1, url: FIXTURE_URL, title: FIXTURE_TITLE, active: true };
  const onMessage = event();
  // Messages from the "content script" go to the background handler the harness installs.
  const toBackground: { handler?: (msg: Record<string, unknown>, sender: { tab: typeof tab }) => void } = {};
  (globalThis as unknown as { __toBackground: typeof toBackground }).__toBackground = toBackground;
  const badge = { text: '', color: '#3b4a5a', title: '' };
  const paintToolbar = () => {
    const el = document.getElementById('fake-toolbar');
    if (!el) return;
    el.querySelector<HTMLElement>('.b')!.textContent = badge.text;
    el.querySelector<HTMLElement>('.b')!.style.background = badge.color;
    el.querySelector<HTMLElement>('.b')!.style.display = badge.text ? 'block' : 'none';
    el.title = badge.title;
  };
  (globalThis as unknown as { chrome: unknown }).chrome = {
    storage: { local, session, onChanged: local.onChanged },
    tabs: {
      query: async () => [tab],
      onActivated: event(),
      onUpdated: event(),
      // Background → content script.
      sendMessage: async (_id: number, msg: unknown) => onMessage.fire(msg, {}),
    },
    windows: { onFocusChanged: event() },
    permissions: { contains: async () => true, request: async () => true, remove: async () => true },
    runtime: {
      onMessage,
      sendMessage: (msg: Record<string, unknown>) => {
        toBackground.handler?.(msg, { tab });
        return Promise.resolve();
      },
    },
    action: {
      setBadgeText: async ({ text }: { text: string }) => ((badge.text = text), paintToolbar()),
      setBadgeBackgroundColor: async ({ color }: { color: string }) => ((badge.color = color), paintToolbar()),
      setBadgeTextColor: async () => undefined,
      setTitle: async ({ title }: { title: string }) => ((badge.title = title), paintToolbar()),
    },
    sidePanel: { open: async () => undefined },
    scripting: {
      // Run the injected function against this document, as Chrome would in the tab.
      async executeScript({ func, args = [] }: { func: (...a: unknown[]) => unknown; args?: unknown[] }) {
        const result = func(...args);
        // extractPageInPage reads location.href; report the fixture URL instead.
        if (result && typeof result === 'object' && 'paragraphs' in result) Object.assign(result, { url: FIXTURE_URL, title: FIXTURE_TITLE });
        return [{ result }];
      },
    },
  };

  if (opts.mode === 'detect') {
    local.data.settings = { engine: 'nano', autoDetect: true, autoAnalyze: true };
  }
  if (opts.mode === 'changed') {
    // Pretend we analyzed an older version of this policy last week.
    local.data[`doc:${FIXTURE_URL}`] = olderRecord();
  }
  installFakeNano();
}

/** A scripted stand-in for Gemini Nano that answers from the fixture. */
function installFakeNano() {
  const findings = [
    f('content_license', 'high', 'They can use your notes for anything, forever', 'You give Driftwood a permanent license to copy, change, and share anything you upload, even to advertise the app.', 'You grant Driftwood a worldwide, royalty-free, perpetual, irrevocable license to use, copy, modify, and distribute Your Content for any purpose'),
    f('ai_training', 'high', 'Your private notes train their AI', 'Even notes you never share can be used to train Driftwood’s machine-learning models.', 'We may use Your Content, including private notes, to train and improve our machine learning models.'),
    f('arbitration', 'high', 'No court, no class actions', 'Disputes go to private arbitration and you give up joining a class action or a jury trial.', 'Any dispute arising from these Terms will be resolved by binding individual arbitration, and you waive any right to participate in a class action or jury trial.', 'Email optout@driftwood.example within 30 days of signing up to keep your right to sue.'),
    f('refunds', 'medium', 'Hard to cancel, no refunds', 'Plans auto-renew, cancelling means emailing support 14 days ahead, and nothing is refunded.', 'To cancel, you must contact support by email at least 14 days before your renewal date. All fees are non-refundable'),
    f('data_sharing', 'medium', 'Shared with ad partners', 'Your personal information goes to advertising partners who can combine it with what they already know about you.', 'We may share personal information with advertising and analytics partners, who may combine it with other information they hold about you.', 'Turn off personalized ads in Settings → Privacy → Ad preferences.'),
    f('termination', 'medium', 'They can close your account anytime', 'Driftwood can suspend or delete your account for any reason, without warning.', 'We may suspend or terminate your account at any time, for any reason, without notice.'),
    f('data_retention', 'low', 'Backups kept for 3 years', 'Notes are deleted within 30 days of closing your account, but backups and usage data can stay for 3 years.', 'we may retain backups and usage data for up to 3 years'),
    f('liability', 'low', 'They owe you at most $10', 'If something goes wrong, Driftwood’s liability is capped at $10 or one month of fees.', 'our total liability to you is limited to the greater of $10 or the amount you paid us in the past month'),
    f('jurisdiction', 'low', 'Cayman Islands law', 'The terms are governed by Cayman Islands law, which may be far from where you live.', 'These Terms are governed by the laws of the Cayman Islands.'),
    f('user_rights', 'good', 'No selling your data for money', 'Driftwood says it does not sell personal information.', 'We do not sell your personal information for money.'),
    // A deliberately invented quote, to show how unverifiable findings are flagged.
    f('security', 'good', 'Two-factor login available', 'You can protect your account with two-factor authentication.', 'All accounts are protected by mandatory two-factor authentication.'),
  ];

  const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const session = (system: string) => ({
    contextWindow: 9000,
    async clone() {
      return session(system);
    },
    destroy() {},
    async prompt(input: string, opts?: { signal?: AbortSignal }) {
      await delay(900);
      if (opts?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
      if (system.startsWith('You answer questions')) {
        if (/refund|money back|cancel/i.test(input))
          return JSON.stringify({ answer: 'No. All fees are non-refundable, even for part of a billing period, and you have to cancel by email 14 days before renewal.', quote: 'All fees are non-refundable, including for partial billing periods.' });
        return JSON.stringify({ answer: "The document doesn't say.", quote: '' });
      }
      return JSON.stringify({
        summary: 'Driftwood can use everything you write, including private notes, for any purpose and to train its AI, shares your data with ad partners, and makes you settle disputes in private arbitration. Plans auto-renew and are hard to cancel, with no refunds.',
        findings,
      });
    },
  });
  (globalThis as unknown as { LanguageModel: unknown }).LanguageModel = {
    // ?nano=off simulates a model that can't run in the background (not downloaded yet).
    availability: async () => (new URLSearchParams(location.search).get('nano') === 'off' ? 'downloadable' : 'available'),
    create: async (o: { initialPrompts?: { content: string }[] }) => session(o.initialPrompts?.[0]?.content ?? ''),
  };
}

function f(category: string, severity: string, title: string, explanation: string, quote: string, action = '') {
  return { category, severity, title, explanation, quote, action };
}

function olderRecord() {
  return {
    url: FIXTURE_URL,
    title: FIXTURE_TITLE,
    host: 'driftwood.example',
    hash: 'old',
    paragraphs: ['You keep ownership of the notes, images, and files you upload ("Your Content").', 'We collect your name, email address, device identifiers, and usage data.', 'We will never use your notes to train machine learning models.'],
    analysis: {
      summary: 'Older version.',
      findings: [],
      grade: 'B',
      score: 78,
      engine: 'nano',
      model: 'Gemini Nano (on-device)',
      parts: 1,
      analyzedAt: Date.now() - 6 * 24 * 3600 * 1000,
    },
  };
}
