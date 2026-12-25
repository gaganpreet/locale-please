// The six user profiles, on invented sites.
import { describe, expect, it } from 'vitest';
import { compile } from '../../src/core/compile';
import { parseRule, type Rule } from '../../src/core/rule';
import type { Settings } from '../../src/core/settings';
import { applyRules } from './dnr';

function site(domain: string, paths: Record<string, string>, oneStore = false): Rule {
  const versions = Object.fromEntries(
    Object.entries(paths).map(([locale, path]) => [locale, `www.${domain}/${path}`]),
  );
  const parsed = parseRule({
    id: domain.replace('.', '-'),
    domains: [domain],
    switches: [{ type: 'prefix', versions, oneStore }],
    examples: [{ prefer: 'en', from: `https://${domain}/`, to: `https://${domain}/` }],
  });
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
  return parsed.rule;
}

const sites = () => [
  // A shop with a store per region.
  site('example.com', {
    'nl-NL': 'nl-nl',
    'en-US': 'en-us',
    'en-IE': 'en-ie',
    'de-DE': 'de-de',
    'de-CH': 'de-ch',
    'de-AT': 'de-at',
    'fr-FR': 'fr-fr',
    'es-ES': 'es-es',
    'ja-JP': 'ja-jp',
    'pt-BR': 'pt-br',
    'zh-CN': 'zh-cn',
    'zh-TW': 'zh-tw',
    'zh-HK': 'zh-hk',
  }),
  // Global versions only.
  site('example.org', {
    nl: 'nl',
    en: 'en',
    de: 'de',
    fr: 'fr',
    pt: 'pt',
    'zh-Hans': 'zh-hans',
    'zh-Hant': 'zh-hant',
  }),
  // One store, several dialects.
  site(
    'example.net',
    { 'nl-BE': 'be', 'en-GB': 'gb', 'en-US': 'us', 'fr-CA': 'ca', 'de-DE': 'de' },
    true,
  ),
];

// Addresses without "https://www.". A missing target means the page stays.
type Visit = [from: string, to?: string];
type Profile = [
  name: string,
  settings: Omit<Settings, 'storeChange' | 'suggestions'>,
  visits: Visit[],
];

const profiles: Profile[] = [
  [
    'en, nl in NL, then IE',
    { languages: ['en', 'nl'], home: 'NL', fallback: ['IE'] },
    [
      ['example.com/nl-nl', 'example.com/en-ie'],
      ['example.com/de-de', 'example.com/en-ie'],
      ['example.com/en-us'],
      ['example.org/nl', 'example.org/en'],
      ['example.net/be', 'example.net/gb'],
      ['example.net/us'],
    ],
  ],
  [
    'de in ES, then AT',
    { languages: ['de'], home: 'ES', fallback: ['AT'] },
    [
      ['example.com/es-es', 'example.com/de-at'],
      ['example.com/nl-nl', 'example.com/de-at'],
      ['example.com/de-de'],
      ['example.com/de-ch'],
      ['example.org/en', 'example.org/de'],
      ['example.net/us', 'example.net/de'],
    ],
  ],
  [
    'fr, de in CH, then FR',
    { languages: ['fr', 'de'], home: 'CH', fallback: ['FR'] },
    [
      ['example.com/nl-nl', 'example.com/fr-fr'],
      ['example.com/de-ch', 'example.com/fr-fr'],
      ['example.com/fr-fr'],
      ['example.org/de', 'example.org/fr'],
      ['example.net/de', 'example.net/ca'],
    ],
  ],
  [
    'pt-BR in JP, then BR',
    { languages: ['pt-BR'], home: 'JP', fallback: ['BR'] },
    [
      ['example.com/ja-jp', 'example.com/pt-br'],
      ['example.com/en-us', 'example.com/pt-br'],
      ['example.com/pt-br'],
      ['example.org/en', 'example.org/pt'],
      ['example.net/us'],
    ],
  ],
  [
    'en in DE',
    { languages: ['en'], home: 'DE', fallback: [] },
    [
      ['example.com/de-de'],
      ['example.com/nl-nl'],
      ['example.com/en-us'],
      ['example.org/de', 'example.org/en'],
      ['example.net/de', 'example.net/gb'],
    ],
  ],
  [
    'zh-Hant in SG, then TW, HK',
    { languages: ['zh-Hant'], home: 'SG', fallback: ['TW', 'HK'] },
    [
      ['example.com/zh-cn', 'example.com/zh-tw'],
      ['example.com/en-us', 'example.com/zh-tw'],
      ['example.com/zh-hk'],
      ['example.org/zh-hans', 'example.org/zh-hant'],
      ['example.org/en', 'example.org/zh-hant'],
      ['example.net/us'],
    ],
  ],
];

const full = (path: string) => `https://www.${path}/item?id=1`;

describe.each(profiles)('%s', (_, settings, visits) => {
  it.each(visits)('%s -> %s', (from, to) => {
    const compiled = compile(sites(), {
      ...settings,
      storeChange: 'always',
      suggestions: true,
    });
    expect(applyRules(compiled, full(from))).toBe(to && full(to));
    if (to) expect(applyRules(compiled, full(to))).toBeUndefined();
  });
});
