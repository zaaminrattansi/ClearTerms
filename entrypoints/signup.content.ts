/**
 * Opt-in only. Registered at runtime by the background script when the user turns on
 * "Badges on sign-up forms" and grants access to all sites.
 *
 * Finds "Terms" / "Privacy Policy" links inside sign-up or checkout forms and puts a
 * small badge next to them: the grade if we've analyzed that policy before, otherwise
 * a "check" button that opens the side panel on it.
 */
import { canonicalUrl } from '@/lib/text';
import type { DocRecord } from '@/lib/storage';

export default defineContentScript({
  registration: 'runtime',
  matches: ['<all_urls>'],
  main() {
    const LINK_TEXT = /terms|privacy|user agreement|conditions|eula|data policy/i;
    const MARK = 'data-clearterms-badge';

    const inSignupContext = (a: HTMLAnchorElement) => {
      const scope = a.closest('form, label, [role="dialog"], [class*="signup" i], [class*="register" i], [class*="checkout" i]');
      if (!scope) return false;
      return !!scope.querySelector('input[type="checkbox"], input[type="password"], input[type="email"], button[type="submit"]') || scope.tagName === 'LABEL';
    };

    const colors: Record<string, string> = { A: '#1f9d55', B: '#5aa02c', C: '#c58a00', D: '#d9632b', F: '#c53030' };

    async function badgeFor(a: HTMLAnchorElement) {
      a.setAttribute(MARK, '1');
      const url = canonicalUrl(a.href);
      const key = `doc:${url}`;
      const rec = (await chrome.storage.local.get(key))[key] as DocRecord | undefined;

      const b = document.createElement('button');
      b.type = 'button';
      const grade = rec?.analysis.grade;
      b.textContent = grade ? `ClearTerms ${grade}` : 'Check terms';
      b.title = grade ? `${rec!.analysis.findings.filter((f) => f.severity === 'high').length} serious clauses. Click for details.` : 'Summarize this policy with ClearTerms';
      Object.assign(b.style, {
        all: 'initial',
        display: 'inline-block',
        marginLeft: '6px',
        padding: '1px 7px',
        borderRadius: '999px',
        font: '600 11px/16px system-ui, sans-serif',
        color: '#fff',
        background: grade ? colors[grade] : '#3b4a5a',
        cursor: 'pointer',
        verticalAlign: 'middle',
      } satisfies Partial<CSSStyleDeclaration>);
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        chrome.runtime.sendMessage({ type: 'open-policy', url: a.href });
      });
      a.insertAdjacentElement('afterend', b);
    }

    function scan() {
      document.querySelectorAll<HTMLAnchorElement>(`a[href]:not([${MARK}])`).forEach((a) => {
        if (!/^https?:/.test(a.href)) return;
        if (!LINK_TEXT.test(a.textContent ?? '')) return;
        if (!inSignupContext(a)) return;
        badgeFor(a);
      });
    }

    scan();
    let pending = 0;
    new MutationObserver(() => {
      if (pending) return;
      pending = window.setTimeout(() => {
        pending = 0;
        scan();
      }, 500);
    }).observe(document.body, { childList: true, subtree: true });
  },
});
