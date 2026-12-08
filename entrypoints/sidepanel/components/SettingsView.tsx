import { useEffect, useState } from 'react';
import { nanoStatus, type NanoStatus } from '@/lib/engines/nano';
import { CLAUDE_MODELS, GEMINI_MODELS } from '@/lib/engines/models';
import { listDocs, deleteDoc } from '@/lib/storage';
import type { EngineId } from '@/lib/types';
import { useSettings } from '../useSettings';

const API_ORIGIN: Record<Exclude<EngineId, 'nano'>, string> = {
  gemini: 'https://generativelanguage.googleapis.com/*',
  claude: 'https://api.anthropic.com/*',
};

const NANO_TEXT: Record<NanoStatus, string> = {
  available: 'Ready on this computer.',
  downloadable: 'Chrome will download the model (a few GB) the first time you analyze.',
  downloading: 'Chrome is downloading the model…',
  unavailable: "This computer doesn't meet Chrome's requirements (about 22 GB free disk, and a 4 GB+ GPU or 16 GB RAM).",
  unsupported: "This version of Chrome doesn't include the on-device model. Use a desktop Chrome 138 or newer.",
};

export function SettingsView() {
  const { settings, update } = useSettings();
  const [nano, setNano] = useState<NanoStatus | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    nanoStatus().then(setNano);
  }, []);

  const pickEngine = async (engine: EngineId) => {
    // Ask for the API host when choosing a cloud engine (this click is the user gesture).
    if (engine !== 'nano') {
      const ok = await chrome.permissions.request({ origins: [API_ORIGIN[engine]] });
      if (!ok) {
        setNotice('ClearTerms needs permission to contact that API.');
        return;
      }
    }
    setNotice(null);
    update({ engine });
  };

  // Sign-up badges and auto-detect share the all-sites permission: drop it only when both are off.
  const togglePageFeature = async (key: 'signupBadges' | 'autoDetect', on: boolean) => {
    if (on) {
      const ok = await chrome.permissions.request({ origins: ['<all_urls>'] });
      if (!ok) return;
    } else {
      const other = key === 'signupBadges' ? settings.autoDetect : settings.signupBadges;
      if (!other) await chrome.permissions.remove({ origins: ['<all_urls>'] }).catch(() => undefined);
    }
    update({ [key]: on });
  };

  const clearAll = async () => {
    const docs = await listDocs();
    if (!confirm(`Forget all ${docs.length} saved policies? This can't be undone.`)) return;
    await Promise.all(docs.map((d) => deleteDoc(d.url)));
    setNotice('History cleared.');
  };

  return (
    <section className="settings">
      <h2>AI engine</h2>
      <div className="engines" role="radiogroup" aria-label="AI engine">
        <EngineOption id="nano" current={settings.engine} onPick={pickEngine} title="On-device (Gemini Nano)" tag="Free · private">
          Runs inside Chrome. The page never leaves your computer. Smaller model, so findings are less thorough.
          {nano && <div className={`status ${nano}`}>{NANO_TEXT[nano]}</div>}
        </EngineOption>

        <EngineOption id="gemini" current={settings.engine} onPick={pickEngine} title="Google Gemini API" tag="Free tier available">
          Bring your own key from Google AI Studio.
          <div className="callout subtle">On Gemini's free tier, Google uses what you send to improve its products. Use a paid key or the on-device engine for anything sensitive.</div>
          {settings.engine === 'gemini' && (
            <KeyFields
              keyValue={settings.geminiKey}
              onKey={(geminiKey) => update({ geminiKey })}
              model={settings.geminiModel}
              models={GEMINI_MODELS}
              onModel={(geminiModel) => update({ geminiModel })}
              placeholder="AIza…"
              link="https://aistudio.google.com/apikey"
            />
          )}
        </EngineOption>

        <EngineOption id="claude" current={settings.engine} onPick={pickEngine} title="Anthropic Claude API" tag="Most thorough">
          Bring your own key. Paid per use: a typical policy is roughly 5–15¢ on Opus, less on Sonnet or Haiku.
          {settings.engine === 'claude' && (
            <KeyFields
              keyValue={settings.claudeKey}
              onKey={(claudeKey) => update({ claudeKey })}
              model={settings.claudeModel}
              models={CLAUDE_MODELS}
              onModel={(claudeModel) => update({ claudeModel })}
              placeholder="sk-ant-…"
              link="https://platform.claude.com/settings/keys"
            />
          )}
        </EngineOption>
      </div>
      {notice && <div className="callout subtle">{notice}</div>}

      <h2>While you browse</h2>
      <label className="toggle">
        <input type="checkbox" checked={settings.autoDetect} onChange={(e) => togglePageFeature('autoDetect', e.target.checked)} />
        <span>
          <b>Auto-detect Terms and Privacy pages</b>
          <span className="muted">When you open one, the ClearTerms icon shows a badge and a small prompt offers a summary. Other pages are checked locally and nothing is sent anywhere.</span>
        </span>
      </label>
      {settings.autoDetect && (
        <label className="toggle sub-toggle">
          <input type="checkbox" checked={settings.autoAnalyze} disabled={settings.engine !== 'nano'} onChange={(e) => update({ autoAnalyze: e.target.checked })} />
          <span>
            <b>Grade them automatically</b>
            <span className="muted">
              {settings.engine === 'nano'
                ? 'Uses the free on-device model in the background, so the icon shows the grade before you click.'
                : 'Only with the On-device engine, so ClearTerms never spends API credits without a click.'}
            </span>
          </span>
        </label>
      )}
      <label className="toggle">
        <input type="checkbox" checked={settings.signupBadges} onChange={(e) => togglePageFeature('signupBadges', e.target.checked)} />
        <span>
          <b>Badges on sign-up forms</b>
          <span className="muted">Shows a grade next to “I agree to the Terms” links. Nothing is fetched until you click a badge.</span>
        </span>
      </label>
      <p className="muted small-note">Both need Chrome's “all sites” access, which ClearTerms asks for when you turn one on and gives back when both are off.</p>

      <h2>Data</h2>
      <p className="muted">Keys, settings, and saved policies stay in this browser's extension storage. ClearTerms has no server.</p>
      <button className="btn ghost small danger" onClick={clearAll}>
        Clear history
      </button>
    </section>
  );
}

function EngineOption({ id, current, onPick, title, tag, children }: { id: EngineId; current: EngineId; onPick: (id: EngineId) => void; title: string; tag: string; children: React.ReactNode }) {
  const on = id === current;
  return (
    <div className={`engine ${on ? 'on' : ''}`}>
      <button role="radio" aria-checked={on} className="engine-head" onClick={() => !on && onPick(id)}>
        <span className="radio" aria-hidden="true" />
        <span className="engine-title">{title}</span>
        <span className="engine-tag">{tag}</span>
      </button>
      <div className="engine-body">{children}</div>
    </div>
  );
}

function KeyFields(p: { keyValue: string; onKey: (v: string) => void; model: string; models: string[]; onModel: (v: string) => void; placeholder: string; link: string }) {
  const [draft, setDraft] = useState(p.keyValue);
  const [show, setShow] = useState(false);
  useEffect(() => setDraft(p.keyValue), [p.keyValue]);
  return (
    <div className="key-fields">
      <label>
        API key
        <span className="key-row">
          <input type={show ? 'text' : 'password'} value={draft} placeholder={p.placeholder} autoComplete="off" spellCheck={false} onChange={(e) => setDraft(e.target.value)} onBlur={() => draft !== p.keyValue && p.onKey(draft.trim())} />
          <button type="button" className="link" onClick={() => setShow((s) => !s)}>
            {show ? 'Hide' : 'Show'}
          </button>
        </span>
      </label>
      <a href={p.link} target="_blank" rel="noreferrer" className="small-link">
        Get a key ↗
      </a>
      <label>
        Model
        <select value={p.model} onChange={(e) => p.onModel(e.target.value)}>
          {[...new Set([p.model, ...p.models])].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
