// The rule files that ship in a release.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compile } from '../../src/core/compile';
import { needsApproval, parseRule, type Rule } from '../../src/core/rule';
import type { Settings } from '../../src/core/settings';
import { applyRules } from './dnr';

const dir = new URL('../../rules/', import.meta.url);
const read = (file: string) => JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
const approved: string[] = read('approved.json');
const files = readdirSync(dir).filter(
  (file) => file.endsWith('.json') && file !== 'approved.json',
);

function load(file: string): Rule {
  const parsed = parseRule(read(file));
  if (!parsed.ok) throw new Error(`${file}: ${parsed.errors.join('; ')}`);
  return parsed.rule;
}

function preferring(prefer: string): Settings {
  const { language, script, region } = new Intl.Locale(prefer);
  return {
    languages: [script ? `${language}-${script}` : language],
    home: region ?? 'ZZ',
    fallback: [],
    storeChange: 'always',
    suggestions: true,
  };
}

const profiles: [languages: string[], home: string, fallback: string[]][] = [
  [['en', 'nl'], 'NL', ['IE']],
  [['de'], 'ES', ['AT']],
  [['fr', 'de'], 'CH', ['FR']],
  [['pt-BR'], 'JP', ['BR']],
  [['en'], 'DE', []],
  [['zh-Hant'], 'SG', ['TW', 'HK']],
];
const everyone: Settings[] = profiles.map(([languages, home, fallback]) => ({
  languages,
  home,
  fallback,
  storeChange: 'always',
  suggestions: true,
}));

const onDomains = (address: string, domains: string[]) => {
  const { protocol, hostname } = new URL(address);
  return (
    protocol === 'https:' &&
    domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`))
  );
};

describe.each(files)('rules/%s', (file) => {
  const json = read(file);

  it('is valid and named after its id', () => {
    expect(`${load(file).id}.json`).toBe(file);
  });

  it('has examples that pass, also beside all other rules', () => {
    const examples: { prefer: string; from: string; to: string }[] = json.examples ?? [];
    for (const { prefer, from, to } of examples) {
      for (const rules of [[load(file)], files.map(load)]) {
        const compiled = compile(rules, preferring(prefer));
        expect(applyRules(compiled, from), from).toBe(new URL(to).href);
        expect(applyRules(compiled, to), to).toBeUndefined();
      }
    }
  });

  it('never loops or leaves its domains, for any profile', () => {
    const rule = load(file);
    const examples: { from: string; to: string }[] = json.examples ?? [];
    for (const settings of [...everyone, preferring('nl-NL'), preferring('en-IE')]) {
      const compiled = compile([rule], settings);
      for (const address of examples.flatMap(({ from, to }) => [from, to])) {
        const result = applyRules(compiled, address);
        if (result === undefined) continue;
        expect(onDomains(result, json.domains), result).toBe(true);
        expect(applyRules(compiled, result), result).toBeUndefined();
      }
    }
  });

  it('is approved when it needs to be', () => {
    if (needsApproval(load(file))) expect(approved).toContain(json.id);
  });
});

describe('all rules', () => {
  it('lists only existing rules in approved.json', () => {
    for (const id of approved) expect(files).toContain(`${id}.json`);
  });

  it('stays within the limit of the browsers', () => {
    for (const settings of everyone) {
      expect(compile(files.map(load), settings).length).toBeLessThan(1000);
    }
  });

  it.each([
    ['ikea', 'prefix'],
    ['netflix', 'prefix'],
    ['klm', 'prefix'],
    ['apple', 'prefix'],
    ['kayak', 'prefix'],
    ['rabobank', 'pages'],
    ['expedia', 'query'],
    ['booking', 'suffix'],
    ['amazon', 'cookie'],
  ])('has %s with a %s switch', (id, type) => {
    const types = read(`${id}.json`).switches.map((sw: { type: string }) => sw.type);
    expect(types).toContain(type);
  });
});

// Behaviour that was tried on the real sites.
describe('for English, at home in NL with fallback IE', () => {
  const prefs: Settings = {
    languages: ['en'],
    home: 'NL',
    fallback: ['IE'],
    storeChange: 'always',
    suggestions: true,
  };
  const compiled = () => compile(files.map(load), prefs);

  it.each<[string, string | undefined]>([
    ['https://www.ikea.com/nl/nl/cat/x/', 'https://www.ikea.com/nl/en/cat/x/'],
    ['https://www.netflix.com/nl/title/1', 'https://www.netflix.com/nl-en/title/1'],
    ['https://www.klm.nl/information', 'https://www.klm.nl/en/information'],
    ['https://www.klm.nl/en/information', undefined],
    ['https://www.apple.com/nl/iphone/', 'https://www.apple.com/ie/iphone/'],
    ['https://www.apple.com/nl/shop/buy-iphone', undefined],
    ['https://www.kayak.nl/flights', 'https://www.kayak.ie/flights'],
    ['https://www.rabobank.nl/particulieren', 'https://www.rabobank.nl/en/personal'],
    ['https://www.expedia.nl/Hotels', 'https://www.expedia.nl/Hotels?langid=2057'],
    // The part after "#" is no way around a rule.
    ['https://www.apple.com/nl/shop#x', undefined],
    ['https://www.apple.com/nl/login#x', undefined],
    ['https://www.klm.nl/account#x', undefined],
    ['https://www.klm.nl/en#x', undefined],
    ['https://www.rabobank.nl/particulieren#x', 'https://www.rabobank.nl/en/personal#x'],
    ['https://www.expedia.nl/?langid=2057#x', undefined],
    ['https://www.booking.com/x.nl.html#x', 'https://www.booking.com/x.en-gb.html#x'],
    [
      'https://www.booking.com/hotel/nl/x.nl.html',
      'https://www.booking.com/hotel/nl/x.en-gb.html',
    ],
  ])('%s', (from, to) => {
    expect(applyRules(compiled(), from)).toBe(to);
  });

  // Two Dutch pages share this English one, and the first in the file is used.
  it('goes the other way for somebody who prefers Dutch', () => {
    const dutch = compile(files.map(load), { ...prefs, languages: ['nl'] });
    expect(applyRules(dutch, 'https://www.rabobank.nl/en/personal')).toBe(
      'https://www.rabobank.nl/particulieren',
    );
  });

  it('does not move to another store unasked', () => {
    const asking = compile(files.map(load), { ...prefs, storeChange: 'ask' });
    expect(applyRules(asking, 'https://www.kayak.nl/flights')).toBeUndefined();
    expect(applyRules(asking, 'https://www.apple.com/nl/iphone/')).toBeUndefined();
  });
});
