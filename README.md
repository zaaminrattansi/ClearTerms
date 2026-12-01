# ClearTerms

**Know what you're agreeing to.** ClearTerms is a Chrome extension that reads a Terms of Service or Privacy Policy and tells you, in plain English, what it lets the company do. Every finding quotes the clause it came from, and one click highlights that clause on the page.

<p>
  <img src="docs/highlight.jpg" width="49%" alt="A finding about AI training, with its source clause highlighted on the policy page" />
  <img src="docs/report-dark.jpg" width="49%" alt="ClearTerms report in dark mode: grade F, summary, and the first finding" />
</p>

## What it does

- **Grades the policy (A–F)** from the clauses it finds, using a fixed, explainable formula rather than the model's opinion.
- **Quotes its sources.** Each finding includes a verbatim quote. ClearTerms checks every quote against the page and flags any it can't find, so made-up claims are easy to spot.
- **Shows you the clause.** Click a quote and the page scrolls to it and highlights it.
- **Tells you what to do.** When a policy offers a way out (an arbitration opt-out email, an ad-tracking setting), the finding says so.
- **Tracks changes.** Revisit a policy and ClearTerms tells you if it changed, what text was added or removed, and which findings are new.
- **Answers questions.** "Can they sell my photos?" gets an answer quoted from the policy.
- **Compares services** side by side, from your history.
- **Sign-up badges (opt-in).** Shows a grade next to "I agree to the Terms" links on sign-up forms.
- **Share card.** Exports a 1200×630 image of the grade and top findings.

## Private by default

ClearTerms has no server. Pick one of three engines in Settings:

| Engine | Cost | Where your page goes |
|---|---|---|
| **On-device** (Gemini Nano, built into Chrome) | Free | Nowhere. Runs on your computer. |
| **Google Gemini API** (your key) | Free tier, or paid | Google. On the free tier Google uses inputs to improve its products. |
| **Anthropic Claude API** (your key) | Pay per use (roughly 5–15¢ per policy on Opus) | Anthropic |

The on-device engine needs desktop Chrome 138+ and a machine that meets [Chrome's requirements](https://developer.chrome.com/docs/extensions/ai/prompt-api) (about 22 GB free disk, and a 4 GB+ GPU or 16 GB RAM). It's a small model, so long policies are read in parts and findings are less thorough than with the cloud engines.

**Permissions.** The extension asks for no site access at install. Clicking the toolbar icon grants access to the current tab only. Choosing a cloud engine asks for access to that API's domain, and sign-up badges ask for all-sites access only when you turn them on. API keys and history stay in the extension's local storage.

## Install from source

```bash
npm install
npm run build
```

Then open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose `.output/chrome-mv3`. Pin ClearTerms and click its icon on any policy page.

`npm run dev` starts WXT's dev mode with hot reload in a fresh Chrome profile.

## Development

```bash
npm test          # unit tests: quote matching, chunking, diffing, grading, merging
npm run compile   # type-check
npm run harness   # the real side panel next to a sample policy, with chrome.* faked
```

The harness (`dev/`) runs the actual panel UI in a normal browser tab, with a fake `chrome` API and a scripted stand-in for Gemini Nano. Use it for UI work without reloading the extension. Add `?mode=changed` to the URL to see change tracking.

### Layout

```
entrypoints/
  background.ts          opens the side panel; registers the opt-in sign-up script
  sidepanel/             React UI: report, history/compare, settings
  signup.content.ts      sign-up form badges (registered at runtime, opt-in)
lib/
  engines/               on-device Nano, Gemini, and Claude behind one interface
  analyze.ts             chunk → extract findings → verify quotes → merge → grade
  page.ts                functions injected into the page: extract text, highlight quotes
  text.ts                normalization, quote matching, chunking, diffing
  prompt.ts              the one JSON schema and prompts shared by all engines
eval/                    accuracy benchmark against ToS;DR labels
```

## Evaluation

`eval/` scores ClearTerms against [ToS;DR](https://tosdr.org), where volunteers label the clauses of real policies. For each labelled document it fetches the live policy, runs the analysis, and compares the categories flagged with the ones ToS;DR's reviewers flagged.

```bash
npm run eval -- --dry                               # build the dataset only, no model calls
GEMINI_API_KEY=... npm run eval -- --engine gemini
ANTHROPIC_API_KEY=... npm run eval -- --engine claude --model claude-sonnet-5-5
```

It reports per-category recall and precision plus the share of quotes that verified. ToS;DR labels are incomplete for most services, so precision is a lower bound: many "false positives" are real clauses nobody has labelled yet. Fetched data is cached in `eval/data/` and not committed; it belongs to ToS;DR and its contributors.

## Roadmap

- Publish to the Chrome Web Store
- Firefox build (WXT supports it; the on-device engine is Chrome-only)
- Summarize *what changed* in a policy, not just which paragraphs moved
- Background checks for policies you've accepted
