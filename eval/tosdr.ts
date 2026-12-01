/**
 * Builds an evaluation set from ToS;DR (https://tosdr.org), whose volunteers label the
 * clauses of real Terms and Privacy Policies. Fetched data is cached in eval/data/ and
 * is not committed: it belongs to ToS;DR and its contributors.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { mapCase, polarityOf, type Polarity } from './mapping';
import type { Category } from '../lib/types';

const API = 'https://api.tosdr.org';
const DATA_DIR = new URL('./data/', import.meta.url);
const UA = 'ClearTerms-eval';

export interface EvalDoc {
  service: string;
  rating: string;
  docName: string;
  url: string;
  /** Category + polarity labels from approved ToS;DR points on this document. */
  expected: { category: Category; polarity: Polarity; title: string }[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson<T>(url: string, tries = 5): Promise<T> {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': UA } });
    if (res.status === 429) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || 4000 * 2 ** i;
      await sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return (await res.json()) as T;
  }
  throw new Error(`${url}: still rate-limited after ${tries} tries`);
}

interface Service {
  id: number;
  name: string;
  slug: string;
  rating: string;
  documents: { id: number; name: string; url: string }[];
  points: { title: string; status: string; document_id: number | null; case: { title: string; classification: string } }[];
}

export async function loadService(query: string): Promise<EvalDoc[]> {
  await mkdir(DATA_DIR, { recursive: true });
  const cache = new URL(`${query.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, DATA_DIR);
  let svc: Service;
  if (existsSync(cache)) {
    svc = JSON.parse(await readFile(cache, 'utf8'));
  } else {
    const search = await getJson<{ services: { id: number; name: string }[] }>(`${API}/search/v5?query=${encodeURIComponent(query)}`);
    const hit = search.services.find((s) => s.name.toLowerCase() === query.toLowerCase()) ?? search.services[0];
    if (!hit) throw new Error(`No ToS;DR service matches "${query}"`);
    await sleep(1500);
    svc = await getJson<Service>(`${API}/service/v3?id=${hit.id}`);
    await writeFile(cache, JSON.stringify(svc, null, 1));
    await sleep(1500);
  }

  return svc.documents
    .map((doc) => {
      const expected = new Map<string, EvalDoc['expected'][number]>();
      for (const p of svc.points) {
        if (p.status !== 'approved' || p.document_id !== doc.id) continue;
        const category = mapCase(p.case.title);
        const polarity = polarityOf(p.case.classification);
        if (!category || !polarity) continue;
        expected.set(`${category}:${polarity}`, { category, polarity, title: p.case.title });
      }
      return { service: svc.name, rating: svc.rating, docName: doc.name, url: doc.url, expected: [...expected.values()] };
    })
    .filter((d) => d.expected.length >= 2);
}
