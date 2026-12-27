import { chooseWithoutAsking } from './choose';
import type { Rule, Switch } from './rule';
import { forSite, type Settings, type Sites } from './settings';

// The result is used as the browsers' declarativeNetRequest rules. Browsers match them
// on the whole address, with the part after "#", so every pattern has to allow for it.

type Redirect =
  | { regexSubstitution: string }
  | {
      transform: {
        scheme: 'https';
        queryTransform: {
          addOrReplaceParams?: { key: string; value: string }[];
          removeParams?: string[];
        };
      };
    };

export interface UrlRule {
  priority: number;
  condition: {
    regexFilter: string;
    requestDomains: string[];
    resourceTypes: ['main_frame'];
    requestMethods: ['get'];
  };
  action: { type: 'allow' } | { type: 'redirect'; redirect: Redirect };
}

type PrefixSwitch = Extract<Switch, { type: 'prefix' }>;
type PagesSwitch = Extract<Switch, { type: 'pages' }>;
type QuerySwitch = Extract<Switch, { type: 'query' }>;
type SuffixSwitch = Extract<Switch, { type: 'suffix' }>;

// The highest priority wins. Prefixes and suffixes use their own length, so that
// the longest one decides, and stay between the query and the exact page numbers.
const PRIORITY = {
  addParam: 1,
  paramPresent: 2,
  replaceParam: 3,
  exactPage: 10_000,
  neverRedirect: 100_000,
};

// Words for login, account and payment pages, as a host label or a path segment.
// Kept in small groups: browsers refuse a regular expression that grows too large.
const PRIVATE_WORDS = [
  'login|log-in|signin|sign-in|sign_in|logon',
  'signup|sign-up|sign_up|register|auth|oauth|sso',
  'account|accounts|myaccount|my-account',
  'checkout|payment|payments|pay|cart|basket',
];

function urlRule(
  priority: number,
  regexFilter: string,
  requestDomains: string[],
  redirect?: Redirect,
): UrlRule {
  return {
    priority,
    condition: {
      regexFilter,
      requestDomains,
      resourceTypes: ['main_frame'],
      requestMethods: ['get'],
    },
    action: redirect ? { type: 'redirect', redirect } : { type: 'allow' },
  };
}

const escapeRegex = (s: string) => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
const escapeSubstitution = (s: string) => s.replaceAll('\\', '\\\\');

/** The address each version goes to, for the versions that are redirected. */
function targets(
  locales: string[],
  settings: Settings,
  oneStore: boolean | undefined,
): Map<string, string> {
  const result = new Map<string, string>();
  for (const from of locales) {
    const to = chooseWithoutAsking(locales, from, settings, oneStore);
    if (to !== undefined) result.set(from, to);
  }
  return result;
}

interface Part {
  text: string;
  regex: string;
  to: string | undefined;
}

/**
 * Rules for prefixes or suffixes. One that stays, but lies inside one that is
 * redirected (`site.com/en` inside `site.com`), needs an "allow" rule of its own.
 */
function longestFirst(
  parts: Part[],
  isInside: (inner: string, outer: string) => boolean,
  domains: string[],
): UrlRule[] {
  return parts.flatMap(({ text, regex, to }) => {
    if (to !== undefined) {
      return [urlRule(text.length, regex, domains, { regexSubstitution: to })];
    }
    const caught = parts.some((o) => o.to !== undefined && isInside(text, o.text));
    return caught ? [urlRule(text.length, regex, domains)] : [];
  });
}

function compilePrefix(sw: PrefixSwitch, domains: string[], settings: Settings) {
  const addresses = sw.versions;
  const to = targets(Object.keys(addresses), settings, sw.oneStore);
  const parts = Object.entries(addresses).map(([locale, address]) => {
    const target = addresses[to.get(locale) ?? ''];
    return {
      text: address,
      regex: `^https?://${escapeRegex(address)}([/?#].*)?$`,
      to: target === undefined ? undefined : `https://${escapeSubstitution(target)}\\1`,
    };
  });
  const isInside = (inner: string, outer: string) => inner.startsWith(`${outer}/`);

  const excepted = Object.values(addresses).flatMap((address) =>
    (sw.except ?? []).map((path) =>
      urlRule(
        PRIORITY.neverRedirect,
        `^https?://${escapeRegex(`${address}/${path}`)}(?:[/?#]|$)`,
        domains,
      ),
    ),
  );
  return [...excepted, ...longestFirst(parts, isInside, domains)];
}

function compileSuffix(sw: SuffixSwitch, domains: string[], settings: Settings) {
  const suffixes = sw.versions;
  const to = targets(Object.keys(suffixes), settings, sw.oneStore);
  // A host alone needs a slash after it; a path given in "on" may end right there.
  const parts = sw.on.flatMap((address) => {
    const before = `${escapeRegex(address)}${address.includes('/') ? '(?:/[^?#]*)?' : '/[^?#]*'}`;
    return Object.entries(suffixes).map(([locale, suffix]) => {
      const target = suffixes[to.get(locale) ?? ''];
      return {
        text: suffix,
        regex: `^https?://(${before})${escapeRegex(suffix)}([?#].*)?$`,
        to:
          target === undefined
            ? undefined
            : `https://\\1${escapeSubstitution(target)}\\2`,
      };
    });
  });
  const isInside = (inner: string, outer: string) =>
    inner !== outer && inner.endsWith(outer);
  return longestFirst(parts, isInside, domains);
}

function compilePages(sw: PagesSwitch, domains: string[], settings: Settings) {
  return sw.pages.flatMap((page) => {
    const addresses = page;
    const to = targets(Object.keys(addresses), settings, sw.oneStore);
    return [...to].map(([from, target]) => {
      const source = escapeRegex((addresses[from] ?? '').replace(/\/$/, ''));
      return urlRule(PRIORITY.exactPage, `^https?://${source}/?([?#].*)?$`, domains, {
        regexSubstitution: `https://${escapeSubstitution(addresses[target] ?? '')}\\1`,
      });
    });
  });
}

function compileQuery(sw: QuerySwitch, domains: string[], settings: Settings) {
  const values = sw.versions;
  const locales = [...new Set([...Object.keys(values), sw.default ?? []].flat())];
  const to = targets(locales, settings, sw.oneStore);
  const param = escapeRegex(sw.param);

  const change = (target: string): Redirect => {
    const value = values[target];
    return {
      transform: {
        scheme: 'https',
        queryTransform:
          value === undefined
            ? { removeParams: [sw.param] }
            : { addOrReplaceParams: [{ key: sw.param, value }] },
      },
    };
  };

  return sw.on.flatMap((address) => {
    const page = `^https?://${escapeRegex(address)}(?:/[^?#]*)?`;
    const rules: UrlRule[] = [];
    for (const [locale, value] of Object.entries(values)) {
      const target = to.get(locale);
      if (target === undefined) continue;
      const regex = `${page}\\?(?:[^#]*&)?${param}=${escapeRegex(value)}(?:[&#]|$)`;
      rules.push(urlRule(PRIORITY.replaceParam, regex, domains, change(target)));
    }

    const whenAbsent = sw.default === undefined ? undefined : to.get(sw.default);
    if (whenAbsent !== undefined) {
      // A regular expression cannot say "without this parameter", so one rule
      // takes every page and a stronger one keeps those that have it.
      const present = `${page}\\?(?:[^#]*&)?${param}(?:[=&#]|$)`;
      rules.push(urlRule(PRIORITY.paramPresent, present, domains));
      rules.push(
        urlRule(PRIORITY.addParam, `${page}(?:[?#]|$)`, domains, change(whenAbsent)),
      );
    }
    return rules;
  });
}

function compileSwitch(sw: Switch, domains: string[], settings: Settings): UrlRule[] {
  switch (sw.type) {
    case 'prefix':
      return compilePrefix(sw, domains, settings);
    case 'suffix':
      return compileSuffix(sw, domains, settings);
    case 'pages':
      return compilePages(sw, domains, settings);
    case 'query':
      return compileQuery(sw, domains, settings);
    case 'cookie':
      return [];
  }
}

const PRIVATE_PAGES = PRIVATE_WORDS.flatMap((words) => [
  `^https?://(?:${words})\\.`,
  `^https?://[^?#]*/(?:${words})(?:[/.?#]|$)`,
]);

/** Whether this is a login, account or payment page. */
export const isPrivatePage = (url: string) =>
  PRIVATE_PAGES.some((pattern) => new RegExp(pattern, 'i').test(url));

function neverRedirectPrivatePages(domains: string[]): UrlRule[] {
  return PRIVATE_PAGES.map((pattern) =>
    urlRule(PRIORITY.neverRedirect, pattern, domains),
  );
}

export function compile(rules: Rule[], settings: Settings, sites: Sites = {}): UrlRule[] {
  const used = rules.filter((rule) => sites[rule.id] !== 'off');
  const compiled = used.flatMap((rule) => {
    const own = forSite(settings, rule, sites[rule.id]);
    return rule.switches.flatMap((sw) => compileSwitch(sw, rule.domains, own));
  });
  if (compiled.length === 0) return [];

  // Where two maps share a source address, the first one decides.
  const unique = new Map<string, UrlRule>();
  for (const rule of compiled) {
    const { regexFilter } = rule.condition;
    if (!unique.has(regexFilter)) unique.set(regexFilter, rule);
  }
  const domains = [...new Set(used.flatMap((rule) => rule.domains))];
  return [...neverRedirectPrivatePages(domains), ...unique.values()];
}
