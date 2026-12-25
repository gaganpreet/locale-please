import { describe, expect, it } from 'vitest';
import { cookieValue, writeValue } from '../../src/core/cookie';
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

describe('cookieValue with a field', () => {
  const field = {
    type: 'cookie' as const,
    name: 'prefs',
    field: 'lang',
    domain: 'example.com',
    versions: { 'nl-NL': 'nl_NL', 'en-US': 'en_US' },
    oneStore: true,
  };

  it.each<[string, string | undefined, string | undefined]>([
    [
      'replaces the field and nothing else',
      'x_lang=nl_NL&lang=nl_NL&d=0|0&u=',
      'x_lang=nl_NL&lang=en_US&d=0|0&u=',
    ],
    ['makes up no cookie', undefined, undefined],
    ['adds no field', 'site=nld&x_lang=nl_NL', undefined],
    ['keeps a value that it does not know', 'lang=fr_FR', undefined],
  ])('%s', (_, current, expected) => {
    expect(cookieValue(field, current, settings('en'))).toBe(expected);
  });

  it('writes nothing where the field has gone', () => {
    expect(writeValue(field, 'site=nld', 'nl_NL')).toBeUndefined();
  });
});
