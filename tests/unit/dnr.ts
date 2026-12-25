// Applies compiled rules to an address the way declarativeNetRequest does.
// tests/browser/dnr.test.mjs compares it with real browsers, which keeps it honest.
import type { UrlRule } from '../../src/core/compile';

/** Throws on the constructs that JavaScript accepts and RE2 does not. */
function assertRe2(pattern: string): void {
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i];
    if (char === '\\') {
      const next = pattern[++i] ?? '';
      if (/[1-9k]/.test(next)) throw new Error(`RE2: backreference in ${pattern}`);
    } else if (inClass) {
      inClass = char !== ']';
    } else if (char === '[') {
      inClass = true;
    } else if (/^\(\?(=|!|<=|<!)/.test(pattern.slice(i))) {
      throw new Error(`RE2: lookaround in ${pattern}`);
    }
  }
}

function substitute(template: string, match: RegExpMatchArray): string {
  return template.replace(/\\([\s\S]?)/g, (_, next: string) => {
    if (next === '\\') return '\\';
    if (/^\d$/.test(next)) return match[Number(next)] ?? '';
    throw new Error(`Invalid escape in regexSubstitution: ${template}`);
  });
}

type Redirect = Extract<UrlRule['action'], { type: 'redirect' }>['redirect'];

// Works on the text of the query, so that the other parameters keep their encoding.
function transformQuery(original: string, redirect: Redirect): string {
  if (!('transform' in redirect)) throw new Error('not a transform');
  const address = original.replace(/^[a-z]+:/i, `${redirect.transform.scheme}:`);
  const { addOrReplaceParams = [], removeParams = [] } =
    redirect.transform.queryTransform;
  const url = new URL(address);
  const nameOf = (part: string) => part.split('=')[0];
  let parts = url.search
    .slice(1)
    .split('&')
    .filter((part) => part !== '' && !removeParams.includes(nameOf(part) ?? ''));
  for (const { key, value } of addOrReplaceParams) {
    const pair = `${key}=${encodeURIComponent(value)}`;
    if (parts.some((part) => nameOf(part) === key)) {
      parts = parts.map((part) => (nameOf(part) === key ? pair : part));
    } else {
      parts.push(pair);
    }
  }
  url.search = parts.join('&');
  return url.href;
}

/** The address the browser would redirect to, or undefined when it stays. */
export function applyRules(rules: UrlRule[], address: string): string | undefined {
  const url = new URL(address);
  // The fragment is part of what browsers match. Seen in Chromium and Firefox.
  const full = url.href;

  const matching = rules.filter((rule) => {
    const { regexFilter, requestDomains } = rule.condition;
    assertRe2(regexFilter);
    const onDomain = requestDomains.some(
      (domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`),
    );
    return onDomain && new RegExp(regexFilter, 'i').test(full);
  });
  const priority = Math.max(...matching.map((rule) => rule.priority));
  const top = matching.filter((rule) => rule.priority === priority);
  if (top.some((rule) => rule.action.type === 'allow')) return undefined;

  const targets = new Set(
    top.map(({ action, condition }) => {
      if (action.type !== 'redirect') throw new Error('unreachable');
      const { redirect } = action;
      if (!('regexSubstitution' in redirect)) return transformQuery(full, redirect);
      const match = full.match(new RegExp(condition.regexFilter, 'i'));
      if (!match) throw new Error('unreachable');
      const start = match.index ?? 0;
      const replaced =
        full.slice(0, start) +
        substitute(redirect.regexSubstitution, match) +
        full.slice(start + match[0].length);
      return new URL(replaced).href;
    }),
  );
  // Browsers do not promise which of two equal rules wins.
  if (targets.size > 1) throw new Error(`Ambiguous rules for ${address}`);
  const [target] = targets;
  return target;
}
