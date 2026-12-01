/**
 * Functions injected into the inspected page with chrome.scripting.executeScript.
 * Each one must be self-contained: no imports, no closures over module scope.
 */
import type { PageDoc } from './types';

/** Pull the readable policy text out of the page as paragraphs. */
export function extractPageInPage(): PageDoc {
  const body = document.body;
  const bodyLen = body?.innerText.length ?? 0;
  const candidates = Array.from(document.querySelectorAll<HTMLElement>('main, article, [role="main"], #content, .content'));
  let root: HTMLElement = body;
  for (const c of candidates) {
    if (c.innerText.length > bodyLen * 0.4 && c.innerText.length < root.innerText.length) root = c;
  }
  const paragraphs = root.innerText
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 1);

  const text = paragraphs.join(' ').toLowerCase();
  const urlHit = /terms|privacy|legal|tos|eula|policy|conditions|agreement/i.test(location.href + ' ' + document.title);
  const phrases = ['personal information', 'arbitration', 'we may', 'third part', 'governing law', 'terminate', 'cookies', 'you agree', 'liability', 'license'];
  const phraseHits = phrases.filter((p) => text.includes(p)).length;
  return {
    url: location.href,
    title: document.title || location.hostname,
    paragraphs,
    looksLegal: (urlHit && phraseHits >= 2) || phraseHits >= 5,
  };
}

/**
 * Find `quote` in the live page, highlight it with the CSS Custom Highlight API
 * (no DOM mutation), and scroll it into view. Returns whether it was found.
 */
export function highlightInPage(quote: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[‘’‛′]/g, "'")
      .replace(/[“”‟″]/g, '"')
      .replace(/[‐-―−]/g, '-')
      .replace(/ /g, ' ');

  // Build one normalized string of the page's visible text with a map back to (node, offset).
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const el = n.parentElement;
      if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName)) return NodeFilter.FILTER_REJECT;
      if (el.closest('[aria-hidden="true"]')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let flat = '';
  const map: { node: Text; offset: number }[] = [];
  let lastSpace = true;
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const t = norm(n.data);
    for (let i = 0; i < t.length; i++) {
      const ch = /\s/.test(t[i]) ? ' ' : t[i];
      if (ch === ' ' && lastSpace) continue;
      flat += ch;
      map.push({ node: n, offset: i });
      lastSpace = ch === ' ';
    }
    if (!lastSpace) {
      flat += ' ';
      map.push({ node: n, offset: n.data.length });
      lastSpace = true;
    }
  }

  const q = norm(quote).replace(/\s+/g, ' ').trim();
  let start = flat.indexOf(q);
  let len = q.length;
  // Fall back to the longest leading piece of the quote that exists on the page.
  for (const cut of [120, 80, 50, 30]) {
    if (start >= 0) break;
    const piece = q.slice(0, cut);
    if (piece.length < 20) continue;
    start = flat.indexOf(piece);
    len = piece.length;
  }
  if (start < 0) return false;

  const a = map[start];
  const b = map[Math.min(start + len - 1, map.length - 1)];
  const range = document.createRange();
  range.setStart(a.node, a.offset);
  range.setEnd(b.node, Math.min(b.offset + 1, b.node.data.length));

  const STYLE_ID = 'clearterms-highlight-style';
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = '::highlight(clearterms){background:#ffd54a;color:#111;}';
    document.head.appendChild(style);
  }
  const H = (window as unknown as { Highlight?: new (...r: Range[]) => object }).Highlight;
  const registry = (CSS as unknown as { highlights?: Map<string, object> }).highlights;
  if (H && registry) registry.set('clearterms', new H(range));

  const target = a.node.parentElement;
  target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  return true;
}

export function clearHighlightInPage(): void {
  (CSS as unknown as { highlights?: Map<string, object> }).highlights?.delete('clearterms');
}

/** Extract a policy from raw HTML (used for links we have not opened, e.g. from a sign-up form). */
export function extractFromHtml(html: string, url: string): PageDoc {
  const dom = new DOMParser().parseFromString(html, 'text/html');
  dom.querySelectorAll('script, style, noscript, nav, header, footer, svg, iframe').forEach((n) => n.remove());
  const root = dom.querySelector('main, article, [role="main"]') ?? dom.body;
  const BLOCK = 'h1, h2, h3, h4, h5, h6, p, li, td, dd, blockquote, pre';
  // Leaf blocks only, so a <li> containing a <p> is not counted twice.
  const blocks = Array.from(root.querySelectorAll(BLOCK)).filter((b) => !b.querySelector(BLOCK));
  const paragraphs = (blocks.length ? blocks.map((b) => b.textContent ?? '') : (root.textContent ?? '').split(/\n+/))
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 1);
  return { url, title: dom.title || new URL(url).hostname, paragraphs, looksLegal: true };
}
