import { describe, expect, it } from 'vitest';
import { cookieValue } from '../../src/core/cookie';
import type { Settings } from '../../src/core/settings';

const sw = {
  type: 'cookie' as const,
  name: 'locale',
  domain: 'example.com',
  versions: {
    'nl-NL': 'region=NL&lang=nl_NL',
    'en-NL': 'region=NL&lang=en_US',
    'en-IE': 'region=IE&lang=en_IE',
    'de-DE': 'region=DE&lang=de_DE',
  },
};

const settings = (
  language: string,
  home = 'NL',
  storeChange: Settings['storeChange'] = 'ask',
  fallback: string[] = ['IE'],
): Settings => ({
  languages: [language],
  home,
  fallback,
  storeChange,
  suggestions: true,
});

describe('cookieValue', () => {
  it.each<[string, string | undefined, Settings, string | undefined]>([
    ['absent', undefined, settings('en'), 'region=NL&lang=en_US'],
    ['a known value', 'region=NL&lang=nl_NL', settings('en'), 'region=NL&lang=en_US'],
    [
      'its region decides',
      'region=DE&lang=de_DE',
      settings('en', 'IE', 'always', []),
      'region=IE&lang=en_IE',
    ],
    ['already preferred', 'region=IE&lang=en_IE', settings('en'), undefined],
    [
      'another region and currency',
      'region=FR&lang=fr_FR',
      settings('en', 'NL', 'always'),
      undefined,
    ],
    [
      'the same value with one more field',
      'region=NL&lang=nl_NL&cur=USD',
      settings('en', 'NL', 'always'),
      undefined,
    ],
    [
      'ask before changing the store',
      'region=DE&lang=de_DE',
      settings('en', 'BE'),
      undefined,
    ],
    ['absent, store change with ask', undefined, settings('en', 'BE'), undefined],
    [
      'absent, store change with always',
      undefined,
      settings('en', 'BE', 'always'),
      'region=IE&lang=en_IE',
    ],
    ['never', 'region=DE&lang=de_DE', settings('en', 'BE', 'never'), undefined],
    ['no such language', undefined, settings('fr', 'NL', 'always'), undefined],
  ])('%s', (_, current, prefs, expected) => {
    expect(cookieValue(sw, current, prefs)).toBe(expected);
  });

  it('allows any region when there is one store', () => {
    expect(
      cookieValue({ ...sw, oneStore: true }, 'region=NL&lang=nl_NL', settings('de')),
    ).toBe('region=DE&lang=de_DE');
  });
});
