import { createRoot } from 'react-dom/client';
import { installFakeChrome } from './fakeChrome';
import { FIXTURE_SECTIONS, FIXTURE_TITLE } from './fixture';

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

// Import the panel only after the fake chrome global exists.
Promise.all([import('../entrypoints/sidepanel/App'), import('../entrypoints/sidepanel/style.css')]).then(([{ App }]) => {
  createRoot(document.getElementById('panel')!).render(<App />);
});
