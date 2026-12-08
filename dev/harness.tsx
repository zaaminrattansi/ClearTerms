import { createRoot } from 'react-dom/client';
import { installFakeChrome } from './fakeChrome';
import { FIXTURE_SECTIONS, FIXTURE_TITLE, FIXTURE_URL } from './fixture';

const mode = new URLSearchParams(location.search).get('mode') ?? '';
installFakeChrome({ mode });

function Policy() {
  return (
    <article className="policy">
      <h1>{FIXTURE_TITLE}</h1>
      <p className="policy-date">Last updated: November 2, 2026</p>
      {FIXTURE_SECTIONS.map(([h, ps]) => (
        <section key={h}>
          <h2>{h}</h2>
          {ps.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </section>
      ))}
    </article>
  );
}

createRoot(document.getElementById('page')!).render(<Policy />);

if (mode === 'detect') {
  // Run the real detector content script and the real background handler against this page.
  (globalThis as unknown as { defineContentScript: (d: unknown) => unknown }).defineContentScript = (d) => d;
  Promise.all([import('../entrypoints/detect.content'), import('../lib/autodetect')]).then(([detect, auto]) => {
    const bg = (globalThis as unknown as { __toBackground: { handler?: (m: Record<string, unknown>) => void } }).__toBackground;
    bg.handler = (msg) => {
      if (msg.type === 'policy-detected') {
        // The detector reports this harness's URL; treat it as the fixture's.
        const doc = { ...(msg.doc as object), url: FIXTURE_URL, title: FIXTURE_TITLE } as Parameters<typeof auto.onPolicyDetected>[1];
        auto.onPolicyDetected(1, doc);
      }
      if (msg.type === 'open-panel-for-tab') chrome.storage.session.set({ pendingPolicy: { url: FIXTURE_URL, tabId: 1, mode: 'tab', at: Date.now() } });
    };
    chrome.storage.local.onChanged.addListener((changes: Record<string, chrome.storage.StorageChange>) => {
      for (const [key, change] of Object.entries(changes)) {
        if (key.startsWith('doc:') && change.newValue) auto.onRecordSaved(change.newValue as Parameters<typeof auto.onRecordSaved>[0]);
      }
    });
    (detect.default as unknown as { main: () => void }).main();
  });
}

// Import the panel only after the fake chrome global exists.
Promise.all([import('../entrypoints/sidepanel/App'), import('../entrypoints/sidepanel/style.css')]).then(([{ App }]) => {
  createRoot(document.getElementById('panel')!).render(<App />);
});
