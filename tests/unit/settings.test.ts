import { describe, expect, it } from 'vitest';
import {
  forSite,
  parseSettings,
  parseSites,
  type Settings,
  type Sites,
  underRules,
} from '../../src/core/settings';

const good: Settings = {
  languages: ['en-GB', 'nl'],
  home: 'NL',
  fallback: ['IE', 'DE'],
  storeChange: 'never',
  suggestions: false,
};

describe('parseSettings', () => {
  it.each<[string, Settings]>([
    ['a usual one', good],
    ['no fallback', { ...good, fallback: [] }],
    ['a script', { ...good, languages: ['zh-Hant'] }],
    ['ask', { ...good, storeChange: 'ask' }],
    ['always', { ...good, storeChange: 'always' }],
  ])('accepts %s', (_, settings) => {
    expect(parseSettings(structuredClone(settings))).toEqual(settings);
  });

  it.each<[string, unknown]>([
    ['null', null],
    ['a list', [good]],
    ['an empty list of languages', { ...good, languages: [] }],
    ['languages as a string', { ...good, languages: 'en' }],
    ['a language that is not one', { ...good, languages: ['not a language!'] }],
    ['an empty home', { ...good, home: '' }],
  ])('refuses %s', (_, input) => {
    expect(parseSettings(input)).toBeUndefined();
  });

  it('keeps the rest when a choice cannot be read', () => {
    const input = {
      ...good,
      fallback: ['IE', null],
      storeChange: 'maybe',
      suggestions: 1,
    };
    const rest = { fallback: [], storeChange: 'ask', suggestions: true };
    expect(parseSettings(input)).toEqual({ ...good, ...rest });
  });

  it('shows suggestions unless told otherwise', () => {
    const { suggestions: _, ...without } = good;
    expect(parseSettings(without)?.suggestions).toBe(true);
  });
});

describe('parseSites', () => {
  it('leaves out what is not an answer', () => {
    const input = { a: 'always', b: 'off', c: 'on', d: 1, e: null };
    expect(parseSites(input)).toEqual({ a: 'always', b: 'off' });
  });

  it.each([undefined, null, 'off', 1, ['off']])('takes nothing from %j', (input) => {
    expect(parseSites(input)).toEqual({});
  });
});

describe('underRules', () => {
  const rules = [
    {
      id: 'shop',
      domains: ['shop.example', 'shop.test'],
      switches: [{ type: 'prefix' as const, versions: { 'en-IE': 'www.shop.example' } }],
    },
  ];

  it.each<[string, Sites, Sites]>([
    ['moves an answer from before the rule', { 'shop.example': 'off' }, { shop: 'off' }],
    ['also from another domain', { 'shop.test': 'always' }, { shop: 'always' }],
    ['moves "off" from a part of the site', { 'm.shop.test': 'off' }, { shop: 'off' }],
    ['asks again after "always" for a part', { 'm.shop.test': 'always' }, {}],
    ['keeps a newer answer', { shop: 'always', 'shop.test': 'off' }, { shop: 'always' }],
    [
      'never loses "off"',
      { 'shop.example': 'off', 'shop.test': 'always' },
      { shop: 'off' },
    ],
    ['leaves others alone', { 'other.example': 'off' }, { 'other.example': 'off' }],
  ])('%s', (_, sites, moved) => {
    expect(underRules(sites, rules)).toEqual(moved);
  });
});

describe('forSite', () => {
  it('switches without asking only where that was answered', () => {
    const rule = {
      id: 'site',
      domains: ['example.com'],
      switches: [{ type: 'prefix' as const, versions: { 'en-IE': 'www.example.com' } }],
    };
    const always = forSite(good, rule, 'always');
    expect(always.storeChange).toBe('always');
    expect(always.others).toContain('IE');
    expect(forSite(good, rule)).toEqual(good);
  });
});
