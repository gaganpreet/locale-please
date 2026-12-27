import type { Rule, Switch } from './rule';

// Reads an address the way the rules from `compile` match it: without regard to case,
// http like https, and with the longest prefix or suffix deciding.

interface Address {
  /** All parts are in lower case. */
  host: string;
  /** Host and path. */
  path: string;
  /** The parts of the query, such as `id=1`. */
  query: string[];
}

interface Match {
  locale: string | undefined;
  weight: number;
}

// An exact page beats every prefix and suffix, which beat every query parameter.
const EXACT_PAGE = Number.MAX_SAFE_INTEGER;
const QUERY = 0;

// The core has no `URL`. Addresses from a browser are already written the standard way.
const ADDRESS = /^https?:\/\/([^/?#]+)([^?#]*)(?:\?([^#]*))?/;

function read(url: string): Address | undefined {
  const found = ADDRESS.exec(url.toLowerCase());
  if (!found) return undefined;
  const [, host = '', path = '', query = ''] = found;
  return { host, path: `${host}${path || '/'}`, query: query.split('&') };
}

const isUnder = (path: string, start: string) =>
  path === start || path.startsWith(`${start}/`);

export function ruleFor(rules: Rule[], url: string): Rule | undefined {
  // Without a port or a user name.
  const host = read(url)?.host.replace(/^.*@|:\d*$/g, '');
  if (host === undefined) return undefined;
  return rules.find((rule) =>
    rule.domains.some((d) => host === d || host.endsWith(`.${d}`)),
  );
}

function matches(sw: Switch, { path, query }: Address): Match[] {
  switch (sw.type) {
    case 'prefix':
      return Object.entries(sw.versions)
        .filter(([, start]) => isUnder(path, start.toLowerCase()))
        .map(([locale, start]) => ({ locale, weight: start.length }));
    case 'suffix':
      return Object.entries(sw.versions)
        .filter(([, suffix]) => {
          if (!path.endsWith(suffix.toLowerCase())) return false;
          const before = path.slice(0, -suffix.length);
          return sw.on.some((on) => {
            const start = on.toLowerCase();
            // A host alone needs a slash after it.
            return start.includes('/')
              ? isUnder(before, start)
              : before.startsWith(`${start}/`);
          });
        })
        .map(([locale, suffix]) => ({ locale, weight: suffix.length }));
    case 'pages':
      return sw.pages.flatMap((page) =>
        Object.entries(page)
          .filter(([, address]) => {
            const exact = address.toLowerCase().replace(/\/$/, '');
            return path === exact || path === `${exact}/`;
          })
          .map(([locale]) => ({ locale, weight: EXACT_PAGE })),
      );
    case 'query': {
      if (!sw.on.some((on) => isUnder(path, on.toLowerCase()))) return [];
      const param = sw.param.toLowerCase();
      if (!query.some((part) => part.split('=', 1)[0] === param)) {
        return [{ locale: sw.default, weight: QUERY }];
      }
      const found = Object.entries(sw.versions).find(([, value]) =>
        query.includes(`${param}=${value.toLowerCase()}`),
      );
      return [{ locale: found?.[0], weight: QUERY }];
    }
    case 'cookie':
      return [];
  }
}

/** The locale of the page at this address, when the address says. */
export function versionAt(rule: Rule, url: string): string | undefined {
  const address = read(url);
  if (!address) return undefined;
  const found = rule.switches.flatMap((sw) => matches(sw, address));
  // The sort is stable, so the first in the file wins a tie, as in `compile`.
  return found.sort((a, b) => b.weight - a.weight)[0]?.locale;
}

/**
 * Whether the page's own language links count at an address of the rule's site. A rule
 * that knows the address is the only source there, and a cookie is for the whole site.
 */
export const leftToLinks = (rule: Rule, url: string) =>
  versionAt(rule, url) === undefined && rule.switches.every((sw) => sw.type !== 'cookie');
