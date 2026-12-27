import { describe, expect, it } from 'vitest';
import { compile } from '../../src/core/compile';
import { parseRule } from '../../src/core/rule';
import type { Settings } from '../../src/core/settings';
import { applyRules } from './dnr';

const settings = (
  language: string,
  home = 'NL',
  storeChange: Settings['storeChange'] = 'always',
  fallback: string[] = [],
): Settings => ({
  languages: [language],
  home,
  fallback,
  storeChange,
  suggestions: true,
});

function rule(...switches: object[]) {
  const onlyForValidation = {
    prefer: 'en',
    from: 'https://www.example.com/',
    to: 'https://www.example.com/',
  };
  const parsed = parseRule({
    id: 'site',
    domains: ['example.com'],
    switches,
    examples: [onlyForValidation],
  });
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
  return parsed.rule;
}

const W = 'https://www.example.com';
// undefined means: not redirected.
type Visit = [from: string, to: string | undefined];

/** Checks each visit, and that a result is not redirected again. */
function visits(switches: object[], prefs: Settings, table: Visit[]) {
  const compiled = compile([rule(...switches)], prefs);
  it.each(table)('%s -> %s', (from, to) => {
    expect(applyRules(compiled, from)).toBe(to);
    if (to) expect(applyRules(compiled, to)).toBeUndefined();
  });
}

const prefix = {
  type: 'prefix',
  versions: {
    'nl-NL': 'www.example.com/nl',
    'en-NL': 'www.example.com/en',
    'de-NL': 'www.example.com/de',
    'fr-NL': 'www.example.com/fr',
  },
  except: ['shop'],
};

describe('prefix', () => {
  visits([prefix], settings('en'), [
    [`${W}/nl`, `${W}/en`],
    [`${W}/nl/`, `${W}/en/`],
    [`${W}/nl/a/b.html?q=a%20b&r=/nl/#part`, `${W}/en/a/b.html?q=a%20b&r=/nl/#part`],
    [`${W}/nl?q=1`, `${W}/en?q=1`],
    [`${W}/de/a`, `${W}/en/a`],
    ['http://www.example.com/nl/a', `${W}/en/a`],
    ['https://WWW.Example.COM/NL/Page', `${W}/en/Page`],
    // Only at a boundary, and only from the start of the address.
    [`${W}/nls`, undefined],
    [`${W}/nl-be/a`, undefined],
    [`${W}/a/nl/`, undefined],
    [`${W}/?u=${W}/nl/`, undefined],
    [`https://blog.example.com/?u=${W}/nl/`, undefined],
    ['https://www-example.com/nl/', undefined],
    ['https://wwwxexample.com/nl/', undefined],
    ['https://www.example.com.evil.test/nl/', undefined],
    ['https://evil.test/www.example.com/nl/', undefined],
    ['https://shop.www.example.com/nl/', undefined],
    // except, under every version.
    [`${W}/nl/shop`, undefined],
    [`${W}/nl/shop/item`, undefined],
    [`${W}/nl/shop?id=1`, undefined],
    [`${W}/de/shop/item`, undefined],
    [`${W}/nl/shopping`, `${W}/en/shopping`],
    [`${W}/nl/a/shop`, `${W}/en/a/shop`],
  ]);
});

const nested = {
  type: 'prefix',
  versions: {
    'nl-NL': 'www.example.com',
    'en-NL': 'www.example.com/en',
    'de-NL': 'www.example.com/de',
  },
};

describe('a version nested in another, preferring the inner one', () => {
  visits([nested], settings('en'), [
    [`${W}/`, `${W}/en/`],
    [`${W}/a?b=1`, `${W}/en/a?b=1`],
    [`${W}/?b=1`, `${W}/en/?b=1`],
    [`${W}/english`, `${W}/en/english`],
    [`${W}/de/a`, `${W}/en/a`],
    [`${W}/en`, undefined],
    [`${W}/en/a`, undefined],
    [`${W}/EN?a`, undefined],
  ]);
});

describe('a version nested in another, preferring the outer one', () => {
  visits([nested], settings('nl'), [
    [`${W}/en`, `${W}/`],
    [`${W}/en/a?b=1`, `${W}/a?b=1`],
    [`${W}/de/a`, `${W}/a`],
    [`${W}/a`, undefined],
    [`${W}/english`, undefined],
  ]);
});

describe('pages', () => {
  const pages = {
    type: 'pages',
    pages: [
      { nl: 'www.example.com/', en: 'www.example.com/en/' },
      { nl: 'www.example.com/prive', en: 'www.example.com/en/personal' },
      { nl: 'www.example.com/a.b(c)+$', en: 'www.example.com/en/x' },
      { nl: 'www.example.com/sparen/', en: 'www.example.com/en/savings/' },
    ],
  };
  const compiled = compile([rule(pages)], settings('en'));

  it.each<[string, RegExp]>([
    [`${W}/`, /^https:\/\/www\.example\.com\/en\/?$/],
    [`${W}/?a=1#f`, /^https:\/\/www\.example\.com\/en\/?\?a=1#f$/],
    [`${W}/prive`, /\/en\/personal\/?$/],
    [`${W}/prive/?a=1&b=2`, /\/en\/personal\/?\?a=1&b=2$/],
    ['http://www.example.com/prive', /^https:\/\/www\.example\.com\/en\/personal\/?$/],
    [`${W}/a.b(c)+$`, /\/en\/x\/?$/],
    // Listed with a slash at the end, asked without one.
    [`${W}/sparen`, /\/en\/savings\/$/],
  ])('%s', (from, to) => {
    const result = applyRules(compiled, from);
    expect(result).toMatch(to);
    expect(applyRules(compiled, result as string)).toBeUndefined();
  });

  it.each([
    `${W}/prive/sparen`,
    `${W}/privez`,
    `${W}/other`,
    `${W}/aXb(c)+$`,
    `${W}/en/personal`,
  ])('leaves %s', (from) => {
    expect(applyRules(compiled, from)).toBeUndefined();
  });
});

const query = {
  type: 'query',
  on: ['www.example.com'],
  param: 'h.l',
  versions: { 'en-NL': '2057', 'de-NL': '1031' },
  default: 'nl-NL',
};

describe('query, preferring a version with a value', () => {
  visits([query], settings('en'), [
    [`${W}/a`, `${W}/a?h.l=2057`],
    [`${W}/a?x=a%20b#f`, `${W}/a?x=a%20b&h.l=2057#f`],
    [`${W}/a?h.l=1031`, `${W}/a?h.l=2057`],
    [`${W}/a?x=1&h.l=1031&y=2`, `${W}/a?x=1&h.l=2057&y=2`],
    // Text that only looks like the parameter does not count.
    [`${W}/a?q=h.l`, `${W}/a?q=h.l&h.l=2057`],
    [`${W}/a?xh.l=1031`, `${W}/a?xh.l=1031&h.l=2057`],
    [`${W}/a?hxl=1031`, `${W}/a?hxl=1031&h.l=2057`],
    [`${W}/a#h.l=1031`, `${W}/a?h.l=2057#h.l=1031`],
    // Values that are not in the rule are left alone.
    [`${W}/a?h.l=9999`, undefined],
    [`${W}/a?h.l=10310`, undefined],
    [`${W}/a?x=1&h.l=`, undefined],
    [`${W}/a?h.l=2057`, undefined],
    ['https://other.example.com/a', undefined],
  ]);
});

describe('query, preferring the default', () => {
  visits([query], settings('nl'), [
    [`${W}/a?h.l=2057`, `${W}/a`],
    [`${W}/a?x=1&h.l=1031&y=2#f`, `${W}/a?x=1&y=2#f`],
    [`${W}/a`, undefined],
    [`${W}/a?h.l=9999`, undefined],
  ]);
});

describe('query without a default, on a path', () => {
  const noDefault = {
    type: 'query',
    on: ['www.example.com/search'],
    param: 'tl',
    versions: { 'nl-NL': 'nl', 'en-NL': 'en' },
  };
  visits([noDefault], settings('en'), [
    [`${W}/search?tl=nl`, `${W}/search?tl=en`],
    [`${W}/search/x?a=1&tl=nl`, `${W}/search/x?a=1&tl=en`],
    [`${W}/search`, undefined],
    [`${W}/search?a=1`, undefined],
    [`${W}/searching?tl=nl`, undefined],
    [`${W}/other?tl=nl`, undefined],
  ]);
});

describe('suffix', () => {
  const suffix = {
    type: 'suffix',
    on: ['www.example.com/hotel'],
    versions: { nl: '.nl.html', 'en-GB': '.en-gb.html' },
    oneStore: true,
  };
  visits([suffix], settings('en'), [
    [`${W}/hotel/x.nl.html`, `${W}/hotel/x.en-gb.html`],
    [`${W}/hotel/a.b/x.nl.html?a=1#f`, `${W}/hotel/a.b/x.en-gb.html?a=1#f`],
    [`${W}/hotel/x.en-gb.html`, undefined],
    [`${W}/hotel/x.nl.html/more`, undefined],
    [`${W}/hotel/x.nl.htmlx`, undefined],
    [`${W}/hotel/xxnlxhtml`, undefined],
    [`${W}/hotel/x?u=y.nl.html`, undefined],
    [`${W}/other/x.nl.html`, undefined],
  ]);

  // A suffix that ends another one must not be applied twice.
  const overlapping = { ...suffix, versions: { en: '.html', nl: '.nl.html' } };
  describe.each<[string, Visit[]]>([
    [
      'en',
      [
        [`${W}/hotel/x.nl.html`, `${W}/hotel/x.html`],
        [`${W}/hotel/x.html`, undefined],
      ],
    ],
    [
      'nl',
      [
        [`${W}/hotel/x.html`, `${W}/hotel/x.nl.html`],
        [`${W}/hotel/x.nl.html`, undefined],
      ],
    ],
  ])('overlapping, preferring %s', (language, table) => {
    visits([overlapping], settings(language), table);
  });
});

describe('login, account and payment pages', () => {
  const switches: [string, object, string][] = [
    ['prefix', nested, `${W}`],
    ['prefix with a path', prefix, `${W}/nl`],
    ['query', { ...query, param: 'tl' }, `${W}`],
    [
      'suffix',
      { type: 'suffix', on: ['www.example.com'], versions: { nl: '.nl', en: '.en' } },
      `${W}`,
    ],
  ];
  const paths = [
    'login',
    'signin',
    'sign-in',
    'sign_in',
    'log-in',
    'logon',
    'signup',
    'sign-up',
    'sign_up',
    'register',
    'account',
    'accounts',
    'myaccount',
    'my-account',
    'auth',
    'oauth',
    'sso',
    'checkout',
    'payment',
    'payments',
    'pay',
    'cart',
    'basket',
    'LogIn',
    'login.html',
    'a/checkout/step',
    'cart?item=1',
    'account/x.nl',
  ];

  describe.each(switches)('%s', (_, sw, start) => {
    const compiled = compile([rule(sw)], settings('en'));
    // The protection does not depend on the type: one gets every path, the rest one.
    it.each(sw === nested ? paths : ['account/x.nl'])('leaves /%s', (path) => {
      expect(applyRules(compiled, `${start}/${path}`)).toBeUndefined();
    });
  });

  visits([nested], settings('en'), [
    [`${W}/accounting`, `${W}/en/accounting`],
    [`${W}/payment-methods-explained`, `${W}/en/payment-methods-explained`],
    [`${W}/blog/how-to-login-safely`, `${W}/en/blog/how-to-login-safely`],
    [`${W}/a?next=/login`, `${W}/en/a?next=/login`],
    [`${W}/de/login`, undefined],
  ]);

  it.each(['login', 'account', 'auth', 'sso', 'signin', 'pay', 'checkout'])(
    'leaves the host %s.example.com',
    (label) => {
      const hosted = {
        type: 'prefix',
        versions: { nl: `${label}.example.com/nl`, en: `${label}.example.com/en` },
      };
      const compiled = compile([rule(hosted)], settings('en'));
      expect(
        applyRules(compiled, `https://${label}.example.com/nl/home`),
      ).toBeUndefined();
    },
  );

  visits(
    [
      {
        type: 'pages',
        pages: [{ nl: 'www.example.com/login', en: 'www.example.com/en/login' }],
      },
    ],
    settings('en'),
    [[`${W}/login`, undefined]],
  );
});

describe('store changes', () => {
  const stores = {
    type: 'prefix',
    versions: { 'nl-NL': 'www.example.com/nl', 'en-IE': 'www.example.com/ie' },
  };

  it.each<[Settings['storeChange'], boolean, string | undefined]>([
    ['always', false, `${W}/ie/a`],
    ['ask', false, undefined],
    ['never', false, undefined],
    ['ask', true, `${W}/ie/a`],
    ['never', true, `${W}/ie/a`],
  ])('%s, one store: %s', (storeChange, oneStore, to) => {
    const compiled = compile(
      [rule({ ...stores, oneStore })],
      settings('en', 'NL', storeChange, ['IE']),
    );
    expect(applyRules(compiled, `${W}/nl/a`)).toBe(to);
  });

  // The home store exists only for some current pages.
  const mixed = {
    type: 'prefix',
    versions: {
      'nl-NL': 'www.example.com/nl',
      'en-NL': 'www.example.com/en',
      'de-DE': 'www.example.com/de',
    },
  };
  visits([mixed], settings('en', 'NL', 'ask'), [
    [`${W}/nl/a`, `${W}/en/a`],
    [`${W}/de/a`, undefined],
  ]);
});

describe('compile', () => {
  const all = [rule(prefix), rule({ ...query, on: ['q.example.com'] })];

  it('gives narrow, deterministic rules inside the rule domains', () => {
    const compiled = compile(all, settings('en'));
    expect(compile(all, settings('en'))).toEqual(compiled);
    for (const { condition, priority } of compiled) {
      expect(condition.resourceTypes).toEqual(['main_frame']);
      expect(condition.requestMethods).toEqual(['get']);
      expect(condition.requestDomains.length).toBeGreaterThan(0);
      for (const domain of condition.requestDomains) {
        expect(domain).toMatch(/(^|\.)example\.com$/);
      }
      expect(priority).toBeGreaterThanOrEqual(1);
    }
  });

  it('keeps one rule from disturbing another', () => {
    const compiled = compile(all, settings('en'));
    expect(applyRules(compiled, `${W}/nl/a`)).toBe(`${W}/en/a`);
    expect(applyRules(compiled, 'https://q.example.com/a')).toBe(
      'https://q.example.com/a?h.l=2057',
    );
  });

  it('uses at most one redirect per source version', () => {
    const redirects = compile([rule(prefix)], settings('en')).filter(
      (compiled) => compiled.action.type === 'redirect',
    );
    expect(redirects.length).toBeLessThanOrEqual(3);
  });

  it('compiles nothing for cookies', () => {
    const cookie = {
      type: 'cookie',
      name: 'locale',
      domain: 'example.com',
      versions: { nl: 'a', en: 'b' },
      default: 'nl',
      oneStore: true,
    };
    expect(compile([rule(cookie)], settings('en'))).toEqual([]);
  });

  // A rule file may refuse the backslash; if it does not, it must stay a backslash.
  it('does not let a version become a group reference', () => {
    const parsed = parseRule({
      id: 'site',
      domains: ['example.com'],
      switches: [
        { type: 'suffix', on: ['www.example.com'], versions: { nl: '.nl', en: '.\\1' } },
      ],
      examples: [{ prefer: 'en', from: `${W}/a.nl`, to: `${W}/a` }],
    });
    if (!parsed.ok) return;
    const result = applyRules(compile([parsed.rule], settings('en')), `${W}/a.nl`);
    expect(result).toBe(new URL(`${W}/a.\\1`).href);
  });
});

describe('answers per site', () => {
  const sw = {
    type: 'prefix',
    versions: { 'nl-NL': 'www.example.com/nl', 'en-IE': 'www.example.com/en' },
  };
  const ask = settings('en', 'NL', 'ask', ['IE']);
  const visit = (prefs: Settings, sites?: Parameters<typeof compile>[2]) =>
    applyRules(compile([rule(sw)], prefs, sites), `${W}/nl`);

  it('switches a site answered "always" without asking', () => {
    expect(visit(ask)).toBeUndefined();
    expect(visit(ask, { site: 'always' })).toBe(`${W}/en`);
    expect(visit({ ...ask, storeChange: 'never' }, { site: 'always' })).toBe(`${W}/en`);
    expect(visit(ask, { other: 'always' })).toBeUndefined();
  });

  it('has no rules for a site answered "off"', () => {
    const always = { ...ask, storeChange: 'always' as const };
    expect(compile([rule(sw)], always, { site: 'off' })).toEqual([]);
  });
});
