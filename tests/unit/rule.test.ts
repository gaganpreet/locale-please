import { describe, expect, it } from 'vitest';
import { needsApproval, parseRule } from '../../src/core/rule';

const prefix = {
  type: 'prefix',
  versions: { 'nl-NL': 'www.example.com/nl', 'en-NL': 'www.example.com/en' },
};
const pages = {
  type: 'pages',
  pages: [{ nl: 'www.example.com/prive/', en: 'www.example.com/en/personal' }],
};
const query = {
  type: 'query',
  on: ['www.example.com/search'],
  param: 'hl.x_y-1',
  versions: { nl: 'nl' },
  default: 'en',
};
const suffix = {
  type: 'suffix',
  on: ['www.example.com'],
  versions: { nl: '.nl.html', 'en-GB': '.en-gb.html' },
};
const cookie = {
  type: 'cookie',
  name: 'locale',
  domain: 'example.com',
  versions: { 'nl-NL': 'site=a&b_locale=nl_NL', 'en-NL': 'site=a&b_locale=en_US' },
  default: 'nl-NL',
};
const example = {
  prefer: 'en-NL',
  from: 'https://www.example.com/nl/x',
  to: 'https://www.example.com/en/x',
};
const base = {
  id: 'shop-1',
  domains: ['example.com'],
  switches: [prefix],
  examples: [example],
};

const withSwitch = (value: unknown) => ({ ...base, switches: [value] });
const withPrefix = (address: string) =>
  withSwitch({ ...prefix, versions: { ...prefix.versions, 'nl-NL': address } });
const withKey = (key: string) =>
  withSwitch({
    ...prefix,
    versions: { [key]: 'www.example.com/a', nl: 'www.example.com/b' },
  });

describe('parseRule accepts', () => {
  it.each<[string, unknown]>([
    ['a prefix rule', base],
    ['except and oneStore', withSwitch({ ...prefix, except: ['shop'], oneStore: true })],
    ['pages, one ending in a slash', withSwitch(pages)],
    ['a query with one version and a default', withSwitch(query)],
    ['a suffix rule', withSwitch(suffix)],
    [
      'only cookie switches and no examples',
      { id: 'c', domains: ['example.com'], switches: [cookie] },
    ],
    ['verified', { ...base, verified: { 'nl-NL>en-NL': '2026-12-25' } }],
    [
      'several domains and subdomains',
      { ...base, domains: ['example.com', 'example.org'] },
    ],
  ])('%s', (_, input) => {
    expect(parseRule(input)).toMatchObject({ ok: true });
  });
});

// The last column is what the message must mention to say where the problem is.
type Bad = [name: string, input: unknown, where: RegExp];

const bad: Bad[] = [
  ['an unknown field', { ...base, extra: 1 }, /extra/],
  ['an unknown switch field', withSwitch({ ...prefix, regex: '.*' }), /regex/],
  ['an unknown example field', { ...base, examples: [{ ...example, note: '' }] }, /note/],
  ['an unknown type', withSwitch({ ...prefix, type: 'regex' }), /type|switch/i],
  ['no id', { ...base, id: undefined }, /\bid\b/i],
  ['an id with other characters', { ...base, id: 'Shop_1' }, /\bid\b/i],
  ['domains as a string', { ...base, domains: 'example.com' }, /domains/],
  ['no switches', { ...base, switches: [] }, /switch/i],
  [
    'a number as a version',
    withSwitch({ ...prefix, versions: { nl: 1, en: 'www.example.com' } }),
    /switch|version/i,
  ],
  ['oneStore as a string', withSwitch({ ...prefix, oneStore: 'yes' }), /oneStore/],
  ['except as a string', withSwitch({ ...prefix, except: 'shop' }), /except/],
  ['a lower-case region', withKey('en-ie'), /en-ie|version|switch/i],
  ['an underscore locale', withKey('en_IE'), /en_IE|version|switch/i],
  ['a word as a locale', withKey('english language'), /english|version|switch/i],
  [
    'one version',
    withSwitch({ ...prefix, versions: { nl: 'www.example.com' } }),
    /version|switch/i,
  ],
  [
    'the same string twice',
    withPrefix('www.example.com/en'),
    /version|switch|www\.example/i,
  ],
  [
    'one version without a default',
    withSwitch({ ...query, default: undefined }),
    /default|version/i,
  ],
  [
    'only the default version',
    withSwitch({ ...query, default: 'nl' }),
    /version|default/i,
  ],
  [
    'a cookie switch with one version',
    withSwitch({ ...cookie, versions: { nl: 'a' } }),
    /version|switch/i,
  ],
  ['an empty param', withSwitch({ ...query, param: '' }), /param/],
  ['a param with &', withSwitch({ ...query, param: 'a&b' }), /param/],
  ['a param with =', withSwitch({ ...query, param: 'a=b' }), /param/],
  ['a domain without a dot', { ...base, domains: ['example.com', 'com'] }, /domain|com/],
  [
    'a suffix on another host',
    withSwitch({ ...suffix, on: ['www.example.net'] }),
    /\bon\b|example\.net/,
  ],
  [
    'a query on another host',
    withSwitch({ ...query, on: ['www.example.net'] }),
    /\bon\b|example\.net/,
  ],
  [
    'a page on another host',
    withSwitch({
      ...pages,
      pages: [{ nl: 'www.example.net/a', en: 'www.example.com/b' }],
    }),
    /page|example\.net/i,
  ],
  [
    'a page with a query',
    withSwitch({
      ...pages,
      pages: [{ nl: 'www.example.com/a?x=1', en: 'www.example.com/b' }],
    }),
    /page/i,
  ],
  [
    'a cookie for another domain',
    withSwitch({ ...cookie, domain: 'example.net' }),
    /domain|example\.net/,
  ],
  ['no examples', { ...base, examples: [] }, /example/],
  [
    'an http example',
    { ...base, examples: [{ ...example, from: 'http://www.example.com/nl/x' }] },
    /example/,
  ],
  [
    'an example from another host',
    { ...base, examples: [{ ...example, from: 'https://example.net/' }] },
    /example/,
  ],
  [
    'an example to another host',
    { ...base, examples: [{ ...example, to: 'https://evilexample.com/' }] },
    /example/,
  ],
  [
    'a verified key without >',
    { ...base, verified: { 'nl-NL': '2026-12-25' } },
    /verified/,
  ],
  [
    'a verified key with a bad locale',
    { ...base, verified: { 'nl-nl>en-NL': '2026-12-25' } },
    /verified/,
  ],
  [
    'a verified value that is no date',
    { ...base, verified: { 'nl-NL>en-NL': 'yes' } },
    /verified/,
  ],
  [
    'a verified date in another format',
    { ...base, verified: { 'nl-NL>en-NL': '25-12-2026' } },
    /verified/,
  ],
];

const badAddresses = [
  'example.net/nl',
  'evilexample.com/nl',
  'www.example.com.evil.test/nl',
  'www.example.com@evil.test/nl',
  'https://www.example.com/nl',
  'www.example.com:8080/nl',
  'user@www.example.com/nl',
  'www.example.com/nl?a=1',
  'www.example.com/nl#a',
  'www.example.com/*',
  'www.example.com\\nl',
  'www.example.com/n l',
  'www.example.com/nl\n',
  'www.example.com/../nl',
  'www.example.com/nl/',
];

const secrets = [
  'SESSIONID',
  'Auth',
  'csrf_t',
  'XSRF-lang',
  'jwt',
  'userToken',
  'loginPref',
  'passwd',
];

describe('parseRule rejects', () => {
  it.each<Bad>([
    ...bad,
    ...badAddresses.map(
      (address): Bad => [
        `the prefix ${JSON.stringify(address)}`,
        withPrefix(address),
        /switch|version|prefix|example/i,
      ],
    ),
    ['a shared ending as domain', { ...base, domains: ['co.uk'] }, /domains/],
    ['a backslash', withPrefix('www.example.com/a\\b'), /version/],
    [
      'two versions that differ only in case',
      withSwitch({
        type: 'prefix',
        versions: { nl: 'example.com/A', en: 'example.com/a' },
      }),
      /version/,
    ],
    // Each of these makes Chromium or Firefox refuse all rules, not only this one.
    ['a long address', withPrefix(`www.example.com/${'a'.repeat(80)}`), /version/],
    ['a long exception', withSwitch({ ...prefix, except: ['a'.repeat(21)] }), /except/],
    [
      'a long ending',
      withSwitch({ ...suffix, versions: { nl: '.a', en: 'a'.repeat(21) } }),
      /version/,
    ],
    [
      'a long value',
      withSwitch({ ...query, versions: { nl: 'a'.repeat(21) } }),
      /version/,
    ],
    [
      'a long address in on',
      withSwitch({ ...query, on: [`example.com/${'a'.repeat(30)}`] }),
      /on/,
    ],
    [
      'a value with accents',
      withSwitch({ ...query, versions: { fr: 'français' } }),
      /version/,
    ],
    ...secrets.map(
      (name): Bad => [
        `the cookie ${name}`,
        withSwitch({ ...cookie, name }),
        /name|cookie/i,
      ],
    ),
    ...secrets.map(
      (param): Bad => [`the param ${param}`, withSwitch({ ...query, param }), /param/],
    ),
    ...['a;b', 'a,b', 'a b', 'a\r\nb', 'a\u0000b'].flatMap((text): Bad[] => [
      [
        `the cookie name ${JSON.stringify(text)}`,
        withSwitch({ ...cookie, name: text }),
        /name|cookie/i,
      ],
      [
        `the cookie value ${JSON.stringify(text)}`,
        withSwitch({ ...cookie, versions: { nl: text, en: 'c' } }),
        /version|value|cookie|switch/i,
      ],
    ]),
  ])('%s', (_, input, where) => {
    const result = parseRule(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join('\n')).toMatch(where);
  });

  it.each<[unknown]>([
    [undefined],
    [null],
    [0],
    ['{}'],
    [[]],
    [{}],
    [10n],
    [Symbol('rule')],
    [{ id: {}, domains: [null], switches: [null], examples: [null], verified: [] }],
    [withSwitch(5)],
    [withSwitch({ type: 'prefix', versions: null })],
    [withSwitch({ type: 'pages', pages: [null] })],
    [withSwitch({ type: 'query', on: null, param: {}, versions: [] })],
    [
      withSwitch(
        JSON.parse('{"type":"prefix","versions":{"__proto__":"a","constructor":"b"}}'),
      ),
    ],
    [{ ...base, examples: [{ prefer: 1, from: 'not an address', to: null }] }],
  ])('junk without throwing: %o', (input) => {
    expect(parseRule(input)).toMatchObject({ ok: false });
  });
});

describe('needsApproval', () => {
  it.each<[string, unknown, boolean]>([
    ['one domain, no cookie', base, false],
    ['a second domain', { ...base, domains: ['example.com', 'example.org'] }, true],
    ['a cookie switch', { ...base, switches: [prefix, cookie] }, true],
  ])('%s: %#', (_, input, expected) => {
    const parsed = parseRule(input);
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
    expect(needsApproval(parsed.rule)).toBe(expected);
  });
});
