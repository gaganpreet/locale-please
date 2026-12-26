import { describe, expect, it } from 'vitest';
import { cookieValue, writeValue } from '../../src/core/cookie';
import type { Settings } from '../../src/core/settings';

const settings = (...languages: string[]): Settings => ({
  languages,
  home: 'NL',
  fallback: [],
  // With one store there is nothing to ask, whatever this says.
  storeChange: 'never',
  suggestions: true,
});

describe('cookieValue', () => {
  const sw = {
    type: 'cookie' as const,
    name: 'locale',
    domain: 'example.com',
    versions: { 'nl-NL': 'nl_NL', 'en-GB': 'en_GB', 'de-DE': 'de_DE' },
    default: 'nl-NL',
    oneStore: true as const,
  };

  it.each<[string, string | undefined, Settings, string | undefined]>([
    ['another language', 'nl_NL', settings('en'), 'en_GB'],
    ['the first language that there is', 'nl_NL', settings('fr', 'de', 'en'), 'de_DE'],
    ['a language that is read already', 'en_GB', settings('en'), undefined],
    ['absent', undefined, settings('en'), 'en_GB'],
    ['absent, and the default is read', undefined, settings('nl'), undefined],
    ['a value that the rule does not know', 'fr_FR', settings('en'), undefined],
    ['no such language', 'nl_NL', settings('fr'), undefined],
  ])('%s', (_, current, prefs, expected) => {
    expect(cookieValue(sw, current, prefs)).toBe(expected);
  });
});

describe('cookieValue with a field', () => {
  const field = {
    type: 'cookie' as const,
    name: 'prefs',
    field: 'lang',
    domain: 'example.com',
    versions: { 'nl-NL': 'nl_NL', 'en-US': 'en_US' },
    oneStore: true as const,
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
