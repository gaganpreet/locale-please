import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chooseWithoutAsking } from '../../src/core/choose';
import { compile } from '../../src/core/compile';
import { leftToLinks, ruleFor, versionAt } from '../../src/core/locate';
import { localesOf, parseRule, type Rule } from '../../src/core/rule';
import type { Settings } from '../../src/core/settings';
import { applyRules } from './dnr';

const dir = new URL('../../rules/', import.meta.url);
const rules: Rule[] = readdirSync(dir)
  .filter((file) => file.endsWith('.json') && file !== 'approved.json')
  .map((file) => {
    const parsed = parseRule(JSON.parse(readFileSync(new URL(file, dir), 'utf8')));
    if (!parsed.ok) throw new Error(`${file}: ${parsed.errors.join('; ')}`);
    return parsed.rule;
  });

function byId(id: string): Rule {
  const rule = rules.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

describe('ruleFor', () => {
  it.each([
    ['https://apple.com/', 'apple'],
    ['https://www.apple.com/nl/', 'apple'],
    ['http://a.b.apple.com/x?y#z', 'apple'],
    ['https://WWW.Apple.COM/', 'apple'],
    ['https://www.kayak.ie/flights', 'kayak'],
    ['https://www.kayak.nl/', 'kayak'],
  ])('finds %s', (url, id) => {
    expect(ruleFor(rules, url)?.id).toBe(id);
  });

  it.each([
    'https://example.com/',
    'https://notapple.com/',
    'https://apple.com.example.org/',
    'https://example.org/www.apple.com/nl',
    'https://example.org/?u=https://www.apple.com/',
    'about:blank',
    '',
  ])('finds nothing for "%s"', (url) => {
    expect(ruleFor(rules, url)).toBeUndefined();
  });
});

describe('versionAt', () => {
  it.each<[id: string, url: string, locale: string | undefined]>([
    ['ikea', 'https://www.ikea.com/nl/nl', 'nl-NL'],
    ['ikea', 'https://www.ikea.com/nl/en/cat/x?q=1#f', 'en-NL'],
    ['ikea', 'http://WWW.IKEA.COM/NL/EN/', 'en-NL'],
    ['ikea', 'https://www.ikea.com/nl/nlx', undefined],
    ['ikea', 'https://www.ikea.com/fr/fr/', undefined],
    ['ikea', 'https://shop.www.ikea.com/nl/nl/', undefined],
    ['ikea', 'https://www.ikea.com/?u=www.ikea.com/nl/nl', undefined],
    ['ikea', 'https://www.ikea.com/#/nl/nl', undefined],
    // The longest prefix wins.
    ['klm', 'https://www.klm.nl', 'nl-NL'],
    ['klm', 'https://www.klm.nl/en', 'en-NL'],
    ['klm', 'https://www.klm.nl/en?x', 'en-NL'],
    ['klm', 'https://www.klm.nl/english', 'nl-NL'],
    ['booking', 'https://www.booking.com/x.nl.html?a=1#f', 'nl'],
    ['booking', 'https://www.booking.com/X.EN-GB.HTML', 'en-GB'],
    ['booking', 'https://www.booking.com/x.en-us.html', undefined],
    ['booking', 'https://www.booking.com/x?u=y.nl.html', undefined],
    ['expedia', 'https://www.expedia.nl/', 'nl-NL'],
    ['expedia', 'https://www.expedia.nl/Hotels?a=1#langid=2057', 'nl-NL'],
    ['expedia', 'https://www.expedia.nl/?a=1&langid=2057', 'en-NL'],
    ['expedia', 'https://www.expedia.nl/?langid=9999', undefined],
    ['expedia', 'https://other.expedia.nl/', undefined],
    ['rabobank', 'https://www.rabobank.nl', 'nl-NL'],
    ['rabobank', 'https://www.rabobank.nl/particulieren/?a#f', 'nl-NL'],
    ['rabobank', 'https://www.rabobank.nl/en/personal/payments', 'en-NL'],
    ['rabobank', 'https://www.rabobank.nl/particulieren/sparen', undefined],
    // A cookie is not part of the address.
    ['amazon', 'https://www.amazon.nl/', undefined],
  ])('%s: %s is %s', (id, url, locale) => {
    expect(versionAt(byId(id), url)).toBe(locale);
  });

  const suffixRule = (versions: Record<string, string>) => {
    const parsed = parseRule({
      id: 'site',
      domains: ['example.com'],
      switches: [{ type: 'suffix', on: ['www.example.com'], versions }],
      examples: [
        { prefer: 'en', from: 'https://example.com/', to: 'https://example.com/' },
      ],
    });
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
    return parsed.rule;
  };

  it('takes the longest suffix', () => {
    const rule = suffixRule({ en: '.html', nl: '.nl.html' });
    expect(versionAt(rule, 'https://www.example.com/a.nl.html')).toBe('nl');
    expect(versionAt(rule, 'https://www.example.com/a.html')).toBe('en');
  });
});

// Payment pages are never redirected, although their address says which version they are.
const PAYMENT_PAGE = /\/payments(?:[/.?#]|$)/i;

// The popup and the background ask versionAt what the redirect rules have done.
describe('versionAt agrees with the compiled rules', () => {
  const settings = (prefer: string): Settings => {
    const { language, region } = new Intl.Locale(prefer);
    return {
      languages: [language],
      home: region ?? 'NL',
      fallback: ['IE', 'NL'],
      storeChange: 'always',
      suggestions: true,
    };
  };

  /** Every version that the rule lists, and the examples, with the usual variations. */
  function addresses(rule: Rule): string[] {
    const found = new Set<string>();
    const add = (address: string) => {
      const url = new URL(address);
      const at = `${url.host}${url.pathname}`;
      for (const variant of [
        address,
        `${address}#part`,
        `http://${at}${url.search}`,
        `https://${url.host.toUpperCase()}${url.pathname}${url.search}`,
        `https://${at.replace(/\/$/, '')}/more/page${url.search}`,
        `https://${at}zz${url.search}`,
        `https://${at}${url.search || '?'}&other=1`,
        `https://other.${at}`,
      ]) {
        found.add(variant);
      }
    };
    for (const sw of rule.switches) {
      if (sw.type === 'prefix') {
        for (const a of Object.values(sw.versions)) add(`https://${a}`);
      }
      if (sw.type === 'pages') {
        for (const a of sw.pages.flatMap((p) => Object.values(p))) add(`https://${a}`);
      }
      if (sw.type === 'suffix') {
        for (const on of sw.on) {
          for (const s of Object.values(sw.versions)) add(`https://${on}/a/b${s}`);
        }
      }
      if (sw.type === 'query') {
        for (const on of sw.on) {
          add(`https://${on}/`);
          for (const value of [...Object.values(sw.versions), 'unknown']) {
            add(`https://${on}/a?${sw.param}=${value}`);
          }
        }
      }
    }
    for (const e of rule.examples ?? []) {
      add(e.from);
      add(e.to);
    }
    return [...found];
  }

  /**
   * Where the rule should send a page: each switch chooses among its own versions, such as
   * those of one country, and the first in the file that goes anywhere decides.
   */
  function expected(rule: Rule, address: string, prefs: Settings): string | undefined {
    for (const sw of rule.switches) {
      const before = versionAt({ ...rule, switches: [sw] }, address);
      if (before === undefined) continue;
      const to = chooseWithoutAsking(localesOf(sw), before, prefs, sw.oneStore);
      if (to !== undefined) return to;
    }
    return undefined;
  }

  it.each(rules.map((r) => r.id))('%s', (id) => {
    const rule = byId(id);
    for (const prefer of ['en-NL', 'en-IE', 'nl-NL']) {
      const prefs = settings(prefer);
      const compiled = compile([rule], prefs);
      for (const address of addresses(rule)) {
        const before = versionAt(rule, address);
        const result = applyRules(compiled, address);
        const at = `${address} for ${prefer}`;
        if (result !== undefined) {
          expect(before, at).toBeDefined();
          expect(versionAt(rule, result), at).toBe(expected(rule, address, prefs));
        } else if (before !== undefined && !PAYMENT_PAGE.test(address)) {
          // Elsewhere, staying means that there is nothing better to go to.
          expect(expected(rule, address, prefs), at).toBeUndefined();
        }
      }
    }
  });
});

describe('leftToLinks', () => {
  it.each<[id: string, url: string, links: boolean]>([
    ['momondo', 'https://www.momondo.nl/flight-search/AMS-LIS', false],
    ['momondo', 'https://www.momondo.nl/vluchten', true],
    // A page that is never redirected is still one that the rule knows.
    ['apple', 'https://www.apple.com/nl/shop', false],
    ['apple', 'https://www.apple.com/de/', true],
    // A cookie is for the whole site, also where the address says nothing.
    ['skyscanner', 'https://www.skyscanner.nl/', false],
    ['skyscanner', 'https://help.skyscanner.nl/', false],
  ])('%s %s', (id, url, links) => {
    expect(leftToLinks(byId(id), url)).toBe(links);
  });
});
