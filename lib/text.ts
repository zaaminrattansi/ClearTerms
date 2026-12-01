/** Normalize text so a model's quote can be matched against the page despite whitespace, case, and typographic quotes. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”‟″]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/ /g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function words(s: string): string[] {
  return normalize(s)
    .replace(/[^a-z0-9' ]+/g, ' ')
    .split(' ')
    .filter(Boolean);
}

/**
 * Is `quote` really in `doc`? Exact (normalized) substring first, then a
 * shingle overlap so a dropped comma or a changed bullet does not fail it.
 */
export function quoteInDoc(quote: string, doc: string): boolean {
  const q = normalize(quote);
  if (q.length < 12) return false;
  const d = normalize(doc);
  if (d.includes(q)) return true;

  const qw = words(quote);
  if (qw.length < 6) return false;
  const dw = ' ' + words(doc).join(' ') + ' ';
  const n = 5;
  let hit = 0;
  let total = 0;
  for (let i = 0; i + n <= qw.length; i++) {
    total++;
    if (dw.includes(' ' + qw.slice(i, i + n).join(' ') + ' ')) hit++;
  }
  return total > 0 && hit / total >= 0.8;
}

/** Index of the paragraph that contains the quote, or -1. */
export function paragraphOf(quote: string, paragraphs: string[]): number {
  const q = normalize(quote).slice(0, 80);
  return paragraphs.findIndex((p) => normalize(p).includes(q));
}

/** Pack paragraphs into chunks of at most `maxChars`, splitting oversize paragraphs on sentences. */
export function chunkParagraphs(paragraphs: string[], maxChars: number): string[] {
  const chunks: string[] = [];
  let cur = '';
  const push = (piece: string) => {
    if (cur && cur.length + piece.length + 1 > maxChars) {
      chunks.push(cur);
      cur = '';
    }
    cur = cur ? `${cur}\n${piece}` : piece;
  };
  for (const p of paragraphs) {
    if (p.length <= maxChars) {
      push(p);
      continue;
    }
    for (const sentence of p.match(/[^.!?]+[.!?]+\s*|[^.!?]+$/g) ?? [p]) {
      for (let i = 0; i < sentence.length; i += maxChars) push(sentence.slice(i, i + maxChars));
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

/** Pick the chunks most relevant to a question (term overlap), up to a character budget. */
export function relevantText(question: string, paragraphs: string[], budget: number): string {
  const all = paragraphs.join('\n');
  if (all.length <= budget) return all;
  const stop = new Set(['the', 'a', 'an', 'of', 'to', 'and', 'or', 'is', 'are', 'do', 'does', 'can', 'my', 'i', 'they', 'you', 'your', 'in', 'on', 'for', 'with', 'what', 'how', 'it', 'be', 'if', 'me']);
  const terms = words(question).filter((w) => !stop.has(w) && w.length > 2);
  const chunks = chunkParagraphs(paragraphs, 1500);
  const scored = chunks.map((c, i) => {
    const cw = words(c);
    let score = 0;
    for (const t of terms) for (const w of cw) if (w.startsWith(t.slice(0, Math.max(4, t.length - 2)))) score++;
    return { i, c, score: score / Math.sqrt(cw.length + 1) };
  });
  scored.sort((a, b) => b.score - a.score);
  const picked: typeof scored = [];
  let used = 0;
  for (const s of scored) {
    if (used + s.c.length > budget) continue;
    picked.push(s);
    used += s.c.length;
  }
  picked.sort((a, b) => a.i - b.i);
  return picked.map((p) => p.c).join('\n…\n');
}

/** Small stable hash for change detection. */
export function hash(s: string): string {
  let h1 = 0xdeadbeef ^ s.length;
  let h2 = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export interface DocDiff {
  added: string[];
  removed: string[];
}

/** Paragraph-level diff: which paragraphs are new, which disappeared. Order changes are ignored. */
export function diffParagraphs(before: string[], after: string[]): DocDiff {
  const key = (p: string) => normalize(p);
  const b = new Set(before.map(key));
  const a = new Set(after.map(key));
  return {
    added: after.filter((p) => !b.has(key(p))),
    removed: before.filter((p) => !a.has(key(p))),
  };
}

/** Canonical URL for storage: no hash, no tracking params, no trailing slash. */
export function canonicalUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|ref$|fbclid|gclid)/.test(k)) u.searchParams.delete(k);
    return u.toString().replace(/\/$/, '');
  } catch {
    return raw;
  }
}
