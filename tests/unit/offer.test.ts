import { describe, expect, it } from 'vitest';
import { compile } from '../../src/core/compile';
import { offer } from '../../src/core/offer';
import { parseRule, type Rule } from '../../src/core/rule';
import type { Settings } from '../../src/core/settings';
import { applyRules } from './dnr';

const ask: Settings = {
  languages: ['en'],
  home: 'NL',
  fallback: ['IE'],
  storeChange: 'ask',
  suggestions: true,
};

function rule(...switches: object[]): Rule {
  const any = 'https://www.example.com/';
  const parsed = parseRule({
    id: 'site',
    domains: ['example.com'],
    switches,
    examples: [{ prefer: 'en', from: any, to: any }],
  });
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
  return parsed.rule;
}

const W = 'https://www.example.com';
const prefix = {
  type: 'prefix',
  versions: { 'nl-NL': 'www.example.com/nl', 'en-IE': 'www.example.com/en' },
  except: ['shop'],
};
const nested = {
  type: 'prefix',
  versions: { 'nl-NL': 'www.example.com', 'en-IE': 'www.example.com/en' },
};
const pages = {
  type: 'pages',
  pages: [{ 'nl-NL': 'www.example.com/prive', 'en-IE': 'www.example.com/personal' }],
};
const query = {
  type: 'query',
  on: ['www.example.com'],
  param: 'hl',
  versions: { 'en-IE': 'en_IE', 'de-DE': 'de' },
  default: 'nl-NL',
};
const suffix = {
  type: 'suffix',
  on: ['www.example.com/hotel'],
  versions: { 'nl-NL': '.nl.html', 'en-IE': '.en-ie.html' },
};

describe('offer', () => {
  it.each<[string, object, string, string | undefined]>([
    ['prefix', prefix, `${W}/nl/a?b=1#c`, `${W}/en/a?b=1#c`],
    ['an excepted page', prefix, `${W}/nl/shop/x`, undefined],
    ['a login page', prefix, `${W}/nl/login`, undefined],
    ['the offered version', prefix, `${W}/en/a`, undefined],
    ['an address without a version', prefix, `${W}/about`, undefined],
    ['another site', prefix, 'https://www.example.org/nl/', undefined],
    ['the outer of two prefixes', nested, `${W}/a`, `${W}/en/a`],
    ['the inner of two prefixes', nested, `${W}/en/a`, undefined],
    ['an exact page', pages, `${W}/prive?x=1`, `${W}/personal?x=1`],
    ['another page', pages, `${W}/prive/more`, undefined],
    ['a missing parameter', query, `${W}/a`, `${W}/a?hl=en_IE`],
    ['a parameter to replace', query, `${W}/a?x=1&hl=de#f`, `${W}/a?x=1&hl=en_IE#f`],
    ['the offered parameter', query, `${W}/a?hl=en_IE`, undefined],
    ['suffix', suffix, `${W}/hotel/x.nl.html?a=1`, `${W}/hotel/x.en-ie.html?a=1`],
  ])('%s', (_, sw, from, to) => {
    const found = offer(rule(sw), from, ask);
    expect(found).toEqual(to ? { to: 'en-IE', address: to } : undefined);
    if (to) {
      // The same address as the browser would go to without asking.
      const always = compile([rule(sw)], { ...ask, storeChange: 'always' });
      expect(applyRules(always, from)).toBe(to);
    }
  });

  it('can remove a parameter', () => {
    const settings = { ...ask, languages: ['nl'], home: 'IE', fallback: ['NL'] };
    expect(offer(rule(query), `${W}/a?hl=en_IE&y=2`, settings)).toEqual({
      to: 'nl-NL',
      address: `${W}/a?y=2`,
    });
  });

  it('has none for what "always" redirects', () => {
    const settings: Settings = { ...ask, storeChange: 'always' };
    expect(offer(rule(prefix), `${W}/nl`, settings)).toBeUndefined();
  });

  // With "never" the label keeps quiet, but the popup says what there is.
  it.each(['ask', 'always', 'never'] as const)(
    'finds a region that is not listed with "%s"',
    (storeChange) => {
      const settings = { ...ask, fallback: [], storeChange };
      expect(offer(rule(prefix), `${W}/nl/a`, settings)?.to).toBe('en-IE');
    },
  );

  it.each<[string, string[], string[], string[], string]>([
    ['the region of the language', ['nl-NL', 'en-IE', 'en-GB'], ['en-GB'], [], 'en-GB'],
    ['a listed region', ['nl-NL', 'en-GB', 'en-IE'], ['en-GB'], ['IE'], 'en-IE'],
    ['a global version', ['nl-NL', 'en-US', 'en'], ['en'], [], 'en'],
  ])('prefers %s', (_, locales, languages, fallback, to) => {
    const versions = Object.fromEntries(
      locales.map((locale) => [locale, `www.example.com/${locale.toLowerCase()}`]),
    );
    const site = rule({ type: 'prefix', versions });
    const found = offer(site, `${W}/nl-nl/a`, { ...ask, languages, fallback });
    expect(found?.to).toBe(to);
  });

  it('has none where the page is redirected already', () => {
    const versions = {
      'nl-BE': 'www.example.com/nl',
      'fr-BE': 'www.example.com/fr',
      'en-US': 'www.example.com/us',
    };
    const settings = { ...ask, languages: ['en', 'nl'], home: 'BE', fallback: [] };
    const site = rule({ type: 'prefix', versions });
    expect(offer(site, `${W}/fr/a`, settings)).toBeUndefined();
    expect(offer(site, `${W}/nl/a`, settings)?.to).toBe('en-US');
  });

  it('has none when the switch stays in the same store', () => {
    const same = {
      type: 'prefix',
      versions: { 'nl-NL': 'www.example.com/nl', 'en-NL': 'www.example.com/en' },
    };
    expect(offer(rule(same), `${W}/nl`, ask)).toBeUndefined();
  });

  it('has none for a cookie', () => {
    const cookie = {
      type: 'cookie',
      name: 'lang',
      domain: '.example.com',
      versions: { 'nl-NL': 'nl', 'en-IE': 'en' },
      default: 'nl-NL',
      oneStore: true,
    };
    expect(offer(rule(cookie), `${W}/`, ask)).toBeUndefined();
  });
});
