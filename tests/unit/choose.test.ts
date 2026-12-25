import { describe, expect, it } from 'vitest';
import { choose } from '../../src/core/choose';
import type { Settings } from '../../src/core/settings';

function settings(
  languages: string[],
  home: string,
  fallback: string[] = [],
  storeChange: Settings['storeChange'] = 'always',
): Settings {
  return { languages, home, fallback, storeChange, suggestions: true };
}
const same = (to: string) => ({ to, storeChange: false });
const other = (to: string) => ({ to, storeChange: true });

type Case = [
  name: string,
  versions: string[],
  current: string | undefined,
  settings: Settings,
  expected: ReturnType<typeof choose>,
];

const en = settings(['en'], 'NL', ['IE']);

describe('choose', () => {
  it.each<Case>([
    // Already readable: never change only the region.
    ['current is preferred', ['en-NL', 'en-IE'], 'en-IE', en, undefined],
    ['current is preferred, other region', ['en-NL'], 'en-US', en, undefined],
    [
      'current is the second language',
      ['nl-NL', 'de-NL'],
      'nl-NL',
      settings(['en', 'nl'], 'NL'),
      undefined,
    ],
    [
      'first language beats the current second one',
      ['en-NL', 'nl-NL'],
      'nl-NL',
      settings(['en', 'nl'], 'NL'),
      same('en-NL'),
    ],

    // The order of regions.
    [
      'region of the current page first',
      ['en-NL', 'en-IE', 'en-DE'],
      'de-DE',
      en,
      same('en-DE'),
    ],
    ['then home', ['en-IE', 'en-NL'], 'de-DE', en, other('en-NL')],
    ['then fallback', ['en', 'en-IE'], 'de-DE', en, other('en-IE')],
    [
      'fallbacks in order',
      ['en-HK', 'en-TW'],
      'de-DE',
      settings(['en'], 'SG', ['TW', 'HK']),
      other('en-TW'),
    ],
    ['then global', ['en-US', 'en'], 'de-DE', en, other('en')],
    ['never any other region', ['en-US', 'en-GB'], 'nl-NL', en, undefined],
    [
      'next language when only other regions',
      ['en-US', 'fr-NL'],
      'nl-NL',
      settings(['en', 'fr'], 'NL'),
      same('fr-NL'),
    ],
    [
      'region in the setting decides nothing',
      ['en-GB', 'en-IE'],
      'nl-NL',
      settings(['en-GB'], 'IE'),
      other('en-IE'),
    ],
    ['no version in any language', ['nl-NL', 'de-DE'], 'nl-NL', en, undefined],
    ['no versions', [], 'nl-NL', en, undefined],

    // Unknown and global current pages.
    ['unknown page counts as home', ['en-IE', 'en-NL'], undefined, en, same('en-NL')],
    ['unknown page, fallback is another store', ['en-IE'], undefined, en, other('en-IE')],
    ['global page: global comes first', ['en-NL', 'en'], 'nl', en, same('en')],
    ['global page, only a regional version', ['en-NL'], 'nl', en, other('en-NL')],

    // Languages and scripts.
    [
      'traditional Chinese by region',
      ['zh-CN', 'zh-TW'],
      'en-SG',
      settings(['zh-Hant'], 'SG', ['CN', 'TW']),
      other('zh-TW'),
    ],
    [
      'simplified never matches traditional',
      ['zh-CN', 'zh'],
      'en-SG',
      settings(['zh-Hant'], 'SG', ['CN']),
      undefined,
    ],
    [
      'traditional current is preferred',
      ['zh-CN'],
      'zh-HK',
      settings(['zh-TW'], 'CN'),
      undefined,
    ],
    [
      'simplified current is not traditional',
      ['zh-TW'],
      'zh-CN',
      settings(['zh-Hant'], 'TW'),
      other('zh-TW'),
    ],
    [
      'written script matches implied one',
      ['zh-Hant-HK'],
      'en-HK',
      settings(['zh-TW'], 'HK'),
      same('zh-Hant-HK'),
    ],

    // Store changes.
    [
      'never: skips another store',
      ['en-IE'],
      'nl-NL',
      settings(['en'], 'NL', ['IE'], 'never'),
      undefined,
    ],
    [
      'never: does not open a global version',
      ['en'],
      'nl-NL',
      settings(['en'], 'NL', ['IE'], 'never'),
      undefined,
    ],
    [
      'never: takes the next language',
      ['en-IE', 'fr-NL'],
      'nl-NL',
      settings(['en', 'fr'], 'NL', ['IE'], 'never'),
      same('fr-NL'),
    ],
    [
      'never: keeps the same store',
      ['en-IE', 'en-NL'],
      'nl-NL',
      settings(['en'], 'NL', ['IE'], 'never'),
      same('en-NL'),
    ],
    [
      'ask: still reports the change',
      ['en-IE'],
      'nl-NL',
      settings(['en'], 'NL', ['IE'], 'ask'),
      other('en-IE'),
    ],
  ])('%s', (_, versions, current, prefs, expected) => {
    expect(choose(versions, current, prefs)).toEqual(expected);
  });

  it.each<Case>([
    [
      'the exact dialect',
      ['en-US', 'en-GB'],
      'de-DE',
      settings(['en-GB'], 'US'),
      same('en-GB'),
    ],
    [
      'dialects in the order of the settings',
      ['en-GB', 'en-AU'],
      'de-DE',
      settings(['en-AU', 'en-GB'], 'GB'),
      same('en-AU'),
    ],
    [
      'the first language wins over a later dialect',
      ['nl-BE', 'en-US'],
      'de-DE',
      settings(['en', 'nl-BE'], 'BE'),
      same('en-US'),
    ],
    ['then home', ['en-US', 'en-IE', 'en-NL'], 'de-DE', en, same('en-NL')],
    [
      'then fallback',
      ['en-US', 'en', 'en-IE'],
      'de-DE',
      settings(['en-GB'], 'NL', ['IE']),
      same('en-IE'),
    ],
    [
      'then global',
      ['en-US', 'en'],
      'de-DE',
      settings(['en-GB'], 'NL', ['IE']),
      same('en'),
    ],
    ['then the first in the list', ['en-US', 'en-GB'], 'de-DE', en, same('en-US')],
    [
      'any region even with never',
      ['en-US'],
      'de-DE',
      settings(['en'], 'NL', [], 'never'),
      same('en-US'),
    ],
    ['current is preferred', ['en-GB'], 'en-US', settings(['en-GB'], 'GB'), undefined],
  ])('one store: %s', (_, versions, current, prefs, expected) => {
    expect(choose(versions, current, prefs, true)).toEqual(expected);
  });
});
