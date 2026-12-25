// Unit tests apply redirect rules with tests/unit/dnr.ts, a stand-in for the browser's
// declarativeNetRequest. Here the same rules and addresses go to the real one.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, before, describe, it } from 'node:test';
import { BROWSER, startExtension, waitFor } from './harness.mjs';

// The sources import each other without ".ts", which the bundler allows and Node does not.
registerHooks({
  resolve(specifier, context, next) {
    const bare = /^\.\.?\/[^.]*[^./]$/.test(specifier);
    return next(bare ? `${specifier}.ts` : specifier, context);
  },
});
const { compile } = await import('../../src/core/compile.ts');
const { applyRules } = await import('../unit/dnr.ts');

const rule = (id, domain, ...switches) => ({ id, domains: [domain], switches });

const RULES = [
  rule('nested', 'example.com', {
    type: 'prefix',
    versions: {
      'nl-NL': 'www.example.com',
      'en-NL': 'www.example.com/en',
      'de-NL': 'www.example.com/de',
    },
    except: ['shop'],
  }),
  rule('query', 'example.org', {
    type: 'query',
    on: ['www.example.org'],
    param: 'hl',
    versions: { 'en-NL': 'en', 'de-NL': 'de' },
    default: 'nl-NL',
  }),
  rule(
    'paths',
    'example.net',
    {
      type: 'suffix',
      on: ['www.example.net/hotel'],
      versions: { nl: '.nl.html', 'en-GB': '.en-gb.html' },
      oneStore: true,
    },
    {
      type: 'pages',
      pages: [{ 'nl-NL': 'www.example.net/prive', 'en-NL': 'www.example.net/en/my' }],
    },
    {
      type: 'cookie',
      name: 'lang',
      domain: 'example.net',
      versions: { nl: 'nl', en: 'en' },
    },
  ),
];

const COM = 'https://www.example.com';
const ORG = 'https://www.example.org';
const NET = 'https://www.example.net';

const VISITS = {
  en: [
    // Prefixes, the longest one deciding.
    `${COM}/`,
    `${COM}/a?b=1`,
    `${COM}/english`,
    `${COM}/de/a`,
    `${COM}/en/b`,
    'http://www.example.com/c',
    'https://WWW.EXAMPLE.COM/D',
    'https://other.example.com/a',
    `${COM}/a%20b?q=%2Fde%2F&r=a+b#part`,
    `${COM}/café?q=ü`,
    // Exceptions.
    `${COM}/shop/x`,
    `${COM}/login`,
    `${COM}/a/checkout.html`,
    // Adding and replacing a parameter.
    `${ORG}/a`,
    `${ORG}/b?x=a%20b#f`,
    `${ORG}/c#hl=de`,
    `${ORG}/d?hl=de`,
    `${ORG}/e?x=1&hl=de&y=%26`,
    `${ORG}/f?xhl=de`,
    `${ORG}/g?q=a%26hl%3Dde`,
    `${ORG}/h?hl=en`,
    `${ORG}/i?hl=other`,
    `${ORG}/account?hl=de`,
    // Suffixes and exact pages.
    `${NET}/hotel/x.nl.html?a=1#top`,
    `${NET}/hotel/caf%C3%A9.nl.html`,
    `${NET}/hotel/y.en-gb.html`,
    `${NET}/other/x.nl.html`,
    `${NET}/prive`,
    `${NET}/PRIVE/?a=1`,
    `${NET}/prive/more`,
  ],
  nl: [
    `${COM}/en`,
    `${COM}/en/a?b=1`,
    `${COM}/a`,
    // Removing a parameter.
    `${ORG}/a?hl=en`,
    `${ORG}/b?x=1&hl=de&y=2#f`,
    `${ORG}/c`,
    `${NET}/hotel/x.en-gb.html`,
    `${NET}/en/my?a=1`,
  ],
};

describe(`the test stand-in for redirects, against ${BROWSER}`, () => {
  let extension;
  let tab;

  before(async () => {
    extension = await startExtension({ sites: true });
    // Without settings the extension leaves the rules and the tabs alone.
    await extension.reset();
    tab = await extension.openTab();
  });
  after(() => extension?.close());

  for (const [language, addresses] of Object.entries(VISITS)) {
    it(`ends where the browser does, preferring ${language}`, {
      timeout: 60_000,
    }, async () => {
      const rules = compile(RULES, {
        languages: [language],
        home: 'NL',
        fallback: [],
        storeChange: 'always',
      });
      await extension.evaluate(async (added) => {
        const api = (globalThis.browser ?? chrome).declarativeNetRequest;
        await api.updateDynamicRules({
          removeRuleIds: (await api.getDynamicRules()).map((r) => r.id),
          addRules: added.map((r, i) => ({ ...r, id: i + 1 })),
        });
      }, rules);

      const { sites } = extension;
      for (const address of addresses) {
        const expected = applyRules(rules, address) ?? new URL(address).href;
        sites.requests.length = 0;
        // A redirect can make this fail in Firefox; where the tab ends up decides.
        await tab.page.goto(address, { timeout: 5000 }).catch(() => {});
        await waitFor(() => sites.requests.length, `a request for ${address}`);
        // Only one request, so the browser did not stop anywhere on the way.
        assert.deepEqual(sites.urls(), [expected.split('#')[0]], address);
        await tab.landsOn(expected);
      }
    });
  }
});
