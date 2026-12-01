import type { Category } from '../lib/types';

/**
 * Map a ToS;DR case title onto a ClearTerms category. Order matters: the first
 * match wins. Cases that match nothing are left out of scoring.
 */
const RULES: [RegExp, Category][] = [
  [/\bAI training|automated decision|profiling/i, 'ai_training'],
  [/arbitration|class action|reduced time period to take legal/i, 'arbitration'],
  [/refund|renew|billing|fee(s)? (are|is)|charged/i, 'refunds'],
  [/changes? (of|in|to) (the )?(terms|policies)|terms may be changed|change its terms|retroactive|archives of their agreements/i, 'unilateral_changes'],
  [/liabilit|indemnif/i, 'liability'],
  [/court of law|jurisdiction|governing law|processed and stored anywhere/i, 'jurisdiction'],
  [/minor|child/i, 'children'],
  [/two factor|encrypt|security practices|unauthori[sz]ed access|breach/i, 'security'],
  [/licen[sc]|ownership of your content|moral rights|suggestions|edited by the service|non-exclusive use|owner of the ideas/i, 'content_license'],
  [/track|cookie|advertis|pixel|beacon|fingerprint|marketing|promotion/i, 'tracking_ads'],
  [/account (can|may) be (deleted|suspended)|suspended and\/or terminated|terminat|content can be deleted|stop being provided|usernames can be rejected|throttled|fined/i, 'termination'],
  [/retention|may be kept|kept for|record of your data|after you close/i, 'data_retention'],
  [/request access|correction|opt out|retrieve an archive|delete your content|leave this service|limit how your information|complaint mechanism/i, 'user_rights'],
  [/sold|sell|shares? your personal|third part|disclosed|combined across|bankruptcy|government requests|location data|biometric|voice data|collected/i, 'data_sharing'],
];

export function mapCase(title: string): Category | null {
  for (const [re, cat] of RULES) if (re.test(title)) return cat;
  return null;
}

export type Polarity = 'concern' | 'good';

export function polarityOf(classification: string): Polarity | null {
  if (classification === 'bad' || classification === 'blocker') return 'concern';
  if (classification === 'good') return 'good';
  return null; // neutral points are not scored
}
