import * as v from 'valibot';
import { isLanguageTag } from './language-tag';

// Rule files are contributed by others, so everything that is not expected is refused.

const SENSITIVE_NAME = /sess|auth|token|csrf|xsrf|jwt|login|passw/i;
const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
// Endings such as "co.uk" are shared by unrelated sites.
const SHARED_ENDING = /^(ac|co|com|edu|gov|net|org)\.[a-z]{2}$/;
// Chromium refuses all rules when one regular expression gets too large. Measured:
// every combination of these lengths still fits.
const MAX_ADDRESS = 72;
const MAX_ON = 40;
const MAX_VALUE = 20;
// Printable ASCII only, which is all that the browsers accept in a redirect rule.
const PRINTABLE_ASCII = /^[!-~]+$/;

/** A language, with an optional script and region, written the standard way. */
function isLocale(tag: string): boolean {
  if (!isLanguageTag(tag)) return false;
  const { language, script, region } = new Intl.Locale(tag);
  return tag === [language, script, region].filter(Boolean).join('-');
}

/** Whether `text` can be part of an address without changing what the address means. */
function isPlain(text: string): boolean {
  return PRINTABLE_ASCII.test(text) && !/[?#*\\]|\.\./.test(text);
}

const hostOf = (address: string) => address.split('/', 1)[0] ?? '';

function isAddress(address: string): boolean {
  return isPlain(address) && address.length <= MAX_ADDRESS && HOST.test(hostOf(address));
}

function isHttpsAddress(url: string): boolean {
  const host = /^https:\/\/([^/?#]+)\S*$/.exec(url)?.[1];
  return host !== undefined && HOST.test(host);
}

const isObject = (value: unknown) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = v.pipe(v.string(), v.nonEmpty('must not be empty'));
const locale = v.pipe(
  v.string(),
  v.check(isLocale, 'is not a locale in standard form, such as "en-IE"'),
);
const page = v.pipe(
  v.string(),
  v.check(
    isAddress,
    `must be a host, or a host and path, of at most ${MAX_ADDRESS} characters`,
  ),
);
const prefix = v.pipe(
  page,
  v.check((s) => !s.endsWith('/'), 'must not end in a slash'),
);
const exceptPath = v.pipe(
  v.string(),
  v.check(
    (s) => isPlain(s) && s.length <= MAX_VALUE && !s.startsWith('/') && !s.endsWith('/'),
    `must be a path of at most ${MAX_VALUE} characters, without a slash at either end`,
  ),
);
const suffix = v.pipe(
  v.string(),
  v.maxLength(MAX_VALUE, `must be at most ${MAX_VALUE} characters`),
  v.check(isPlain, 'must be the end of a path, such as ".en-gb.html"'),
);

// Valibot would take an array for an object with the keys "0", "1" and so on.
function map<T extends v.GenericSchema<string, string>>(value: T) {
  return v.pipe(
    v.unknown(),
    v.check(isObject, 'must be an object'),
    v.record(locale, value),
  );
}

/** A map of locale to address part, in which no two locales may share one. */
function versions<T extends v.GenericSchema<string, string>>(
  value: T,
  // Browsers ignore case in addresses, so two that differ only in case are one.
  normalize: (s: string) => string = (s) => s.toLowerCase(),
) {
  return v.pipe(
    map(value),
    v.check((m) => {
      const values = Object.values(m).map(normalize);
      return new Set(values).size === values.length;
    }, 'has the same version twice'),
  );
}

function atLeastTwo<T extends v.GenericSchema<string, string>>(value: T) {
  return v.pipe(
    versions(value),
    v.check((m) => Object.keys(m).length >= 2, 'needs at least two versions'),
  );
}

const oneStore = v.optional(v.boolean());
const on = v.pipe(
  v.array(v.pipe(prefix, v.maxLength(MAX_ON, `must be at most ${MAX_ON} characters`))),
  v.minLength(1, 'must not be empty'),
);

const prefixSwitch = v.strictObject({
  type: v.literal('prefix'),
  versions: atLeastTwo(prefix),
  except: v.optional(v.array(exceptPath)),
  oneStore,
});

const pagesSwitch = v.strictObject({
  type: v.literal('pages'),
  pages: v.pipe(
    v.array(
      v.pipe(
        versions(page, (s) => s.toLowerCase().replace(/\/$/, '')),
        v.check((m) => Object.keys(m).length >= 2, 'needs at least two versions'),
      ),
    ),
    v.minLength(1, 'must not be empty'),
  ),
  oneStore,
});

const parameterValue = v.pipe(
  text,
  v.maxLength(MAX_VALUE, `must be at most ${MAX_VALUE} characters`),
  v.regex(PRINTABLE_ASCII, 'may only hold plain letters, digits and signs'),
);

const querySwitch = v.pipe(
  v.strictObject({
    type: v.literal('query'),
    on,
    param: v.pipe(
      v.string(),
      v.maxLength(MAX_VALUE, `must be at most ${MAX_VALUE} characters`),
      v.regex(/^[A-Za-z0-9_.-]+$/, 'may only hold letters, digits, "_", "." and "-"'),
      v.check((s) => !SENSITIVE_NAME.test(s), 'looks like a session or login parameter'),
    ),
    versions: versions(parameterValue, (s) => s),
    default: v.optional(locale),
    oneStore,
  }),
  v.check(
    (s) =>
      new Set([...Object.keys(s.versions), ...(s.default ? [s.default] : [])]).size >= 2,
    'needs at least two versions, counting "default"',
  ),
);

const suffixSwitch = v.strictObject({
  type: v.literal('suffix'),
  on,
  versions: atLeastTwo(suffix),
  oneStore,
});

const cookieText = v.pipe(
  text,
  // \p{Cc} is the control characters.
  v.check((s) => !/[;,\s\p{Cc}]/u.test(s), 'must not hold ";", "," or spaces'),
);

const cookieSwitch = v.strictObject({
  type: v.literal('cookie'),
  name: v.pipe(
    cookieText,
    v.check((s) => !SENSITIVE_NAME.test(s), 'looks like a session or login cookie'),
  ),
  domain: v.pipe(
    v.string(),
    v.check((s) => HOST.test(s.replace(/^\./, '')), 'must be a host'),
  ),
  /** For a cookie such as "a=1&b=2": the one field that is replaced. */
  field: v.optional(
    v.pipe(
      cookieText,
      v.check((s) => !/[=&]/.test(s), 'must not hold "=" or "&"'),
      v.check((s) => !SENSITIVE_NAME.test(s), 'looks like a session or login field'),
    ),
  ),
  versions: atLeastTwo(cookieText),
  /** The version shown without the cookie. */
  default: v.optional(locale),
  /** A cookie is changed without asking, so it must not change the store. */
  oneStore: v.literal(true, 'must be true for a cookie'),
});

const example = v.strictObject({
  prefer: locale,
  from: v.pipe(v.string(), v.check(isHttpsAddress, 'must be an https address')),
  to: v.pipe(v.string(), v.check(isHttpsAddress, 'must be an https address')),
});

const verifiedSwitch = v.pipe(
  v.string(),
  v.check((s) => {
    const parts = s.split('>');
    return parts.length === 2 && parts.every(isLocale);
  }, 'must look like "nl-NL>en-IE"'),
);

const ruleSchema = v.strictObject({
  id: v.pipe(v.string(), v.regex(/^[a-z0-9-]+$/, 'may only hold a-z, 0-9 and "-"')),
  domains: v.pipe(
    v.array(
      v.pipe(
        v.string(),
        v.regex(DOMAIN, 'must be a domain with a dot'),
        v.check((s) => !SHARED_ENDING.test(s), 'is shared by unrelated sites'),
      ),
    ),
    v.minLength(1, 'must not be empty'),
  ),
  switches: v.pipe(
    v.array(
      v.variant('type', [
        prefixSwitch,
        pagesSwitch,
        querySwitch,
        suffixSwitch,
        cookieSwitch,
      ]),
    ),
    v.minLength(1, 'must not be empty'),
  ),
  examples: v.optional(v.array(example)),
  verified: v.optional(
    v.pipe(
      v.unknown(),
      v.check(isObject, 'must be an object'),
      v.record(
        verifiedSwitch,
        v.pipe(v.string(), v.isoDate('must be a date, YYYY-MM-DD')),
      ),
    ),
  ),
});

export type Rule = v.InferOutput<typeof ruleSchema>;
export type Switch = Rule['switches'][number];
export type CookieSwitch = Extract<Switch, { type: 'cookie' }>;

/** Every host that a rule names, with where it is named. */
function hostsIn(rule: Rule): [where: string, host: string][] {
  const found: [string, string][] = [];
  rule.switches.forEach((sw, i) => {
    const where = `switches.${i}`;
    const add = (address: string) => found.push([where, hostOf(address)]);
    if (sw.type === 'prefix') Object.values(sw.versions).forEach(add);
    if (sw.type === 'pages') {
      sw.pages.flatMap((p) => Object.values(p)).forEach(add);
    }
    if (sw.type === 'query' || sw.type === 'suffix') sw.on.forEach(add);
    if (sw.type === 'cookie') add(sw.domain.replace(/^\./, ''));
  });
  rule.examples?.forEach((e, i) => {
    for (const url of [e.from, e.to]) {
      found.push([
        `examples.${i}`,
        hostOf(url.slice('https://'.length).split(/[?#]/)[0] ?? ''),
      ]);
    }
  });
  return found;
}

/** The checks that look at more than one field. */
function crossCheck(rule: Rule): string[] {
  const errors = hostsIn(rule)
    .filter(([, host]) => !rule.domains.some((d) => host === d || host.endsWith(`.${d}`)))
    .map(([where, host]) => `${where}: ${host} is not in "domains"`);
  rule.switches.forEach((sw, i) => {
    if (sw.type !== 'cookie') return;
    if (!sw.field && !sw.default) {
      errors.push(`switches.${i}: needs "default", the version shown without the cookie`);
    }
    if (sw.field && Object.values(sw.versions).some((value) => value.includes('&'))) {
      errors.push(`switches.${i}: a value of a field must not hold "&"`);
    }
  });
  const onlyCookies = rule.switches.every((sw) => sw.type === 'cookie');
  if (!onlyCookies && !rule.examples?.length) {
    errors.push('examples: at least one is needed');
  }
  return errors;
}

export function parseRule(
  input: unknown,
): { ok: true; rule: Rule } | { ok: false; errors: string[] } {
  try {
    const result = v.safeParse(ruleSchema, input);
    if (!result.success) {
      const errors = result.issues.map(
        (issue) => `${v.getDotPath(issue) ?? 'rule'}: ${issue.message}`,
      );
      return { ok: false, errors };
    }
    const errors = crossCheck(result.output);
    return errors.length ? { ok: false, errors } : { ok: true, rule: result.output };
  } catch {
    // Only an input that is not plain data, such as one with a throwing getter.
    return { ok: false, errors: ['rule: could not be read'] };
  }
}

/** Whether the maintainer has to approve the rule by name, in rules/approved.json. */
export function needsApproval(rule: Rule): boolean {
  return rule.domains.length > 1 || rule.switches.some((sw) => sw.type === 'cookie');
}

/** The versions that a switch can go to. */
export function localesOf(sw: Switch): string[] {
  switch (sw.type) {
    case 'prefix':
    case 'suffix':
    case 'cookie':
      return Object.keys(sw.versions);
    case 'pages':
      return sw.pages.flatMap((page) => Object.keys(page));
    case 'query':
      return [...Object.keys(sw.versions), ...(sw.default ? [sw.default] : [])];
  }
}
