import { describe, expect, it } from 'vitest';
import { preview } from '../../src/core/preview';
import { parseRule, type Rule } from '../../src/core/rule';
import type { Settings } from '../../src/core/settings';

const ask: Settings = {
  languages: ['en', 'nl'],
  home: 'NL',
  fallback: ['IE'],
  storeChange: 'ask',
  suggestions: true,
};

function site(locales: string[], oneStore = false): Rule {
  const versions = Object.fromEntries(
    locales.map((locale, i) => [locale, `www.example.com/${i}`]),
  );
  const any = 'https://www.example.com/';
  const parsed = parseRule({
    id: 'site',
    domains: ['example.com'],
    switches: [{ type: 'prefix', versions, oneStore }],
    examples: [{ prefer: 'en', from: any, to: any }],
  });
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
  return parsed.rule;
}

const asks = { result: 'asks', to: 'en-IE', elsewhere: true };
const opens = { result: 'opens', to: 'en-IE', elsewhere: true };
const atHome = { result: 'opens', to: 'en-NL', elsewhere: false };
const stays = { result: 'stays' };

describe('preview', () => {
  const abroad = site(['nl-NL', 'en-IE']);

  it.each<[string, Rule, Partial<Settings>, 'always' | 'off' | undefined, object?]>([
    ['another region', abroad, {}, undefined, asks],
    ['without asking', abroad, { storeChange: 'always' }, undefined, opens],
    ['not listed', abroad, { fallback: [] }, undefined, asks],
    [
      'not listed, without asking',
      abroad,
      { fallback: [], storeChange: 'always' },
      undefined,
      asks,
    ],
    ['not listed, answered "always"', abroad, { fallback: [] }, 'always', opens],
    ['never', abroad, { storeChange: 'never' }, undefined, stays],
    ['answered "always"', abroad, {}, 'always', opens],
    ['"always" over "never"', abroad, { storeChange: 'never' }, 'always', opens],
    ['answered "off"', abroad, { storeChange: 'always' }, 'off', stays],
    ['from the worst at home', site(['en-NL', 'nl-NL']), {}, undefined, atHome],
    ['from an unlisted language', site(['en-NL', 'fr-NL']), {}, undefined, atHome],
    ['nothing better', site(['nl-NL', 'fr-FR']), {}, undefined, stays],
    [
      'one store without regions',
      site(['nl', 'en-GB'], true),
      {},
      undefined,
      { result: 'opens', to: 'en-GB', elsewhere: false },
    ],
    ['no version at home', site(['de-DE', 'en-IE']), {}, undefined, undefined],
    [
      'one store',
      site(['nl-NL', 'en-IE'], true),
      {},
      undefined,
      { ...opens, elsewhere: false },
    ],
  ])('%s', (_, rule, changed, answer, expected) => {
    expect(preview(rule, { ...ask, ...changed }, answer)).toEqual(expected);
  });

  it('does not mix the versions of two countries', () => {
    const rule = site(['de-DE', 'en-DE']);
    const [first] = rule.switches;
    if (first?.type !== 'prefix') throw new Error();
    const versions = { 'nl-NL': 'www.example.com/nl', 'en-NL': 'www.example.com/en' };
    rule.switches.push({ ...first, versions });
    const german = { ...ask, languages: ['nl'], home: 'DE', fallback: [] };
    expect(preview(rule, german)).toEqual(stays);
    expect(preview(rule, { ...german, languages: ['en'] })).toEqual({
      ...atHome,
      to: 'en-DE',
    });
  });

  it('shows what a cookie switch opens', () => {
    const parsed = parseRule({
      id: 'site',
      domains: ['example.com'],
      switches: [
        {
          type: 'cookie',
          name: 'lang',
          domain: '.example.com',
          versions: { 'nl-NL': 'nl', 'en-NL': 'en' },
          default: 'nl-NL',
          oneStore: true,
        },
      ],
    });
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
    expect(preview(parsed.rule, ask)).toEqual({
      result: 'opens',
      to: 'en-NL',
      elsewhere: false,
    });
  });
});
