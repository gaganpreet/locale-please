import { describe, expect, it } from 'vitest';
import { parseSettings, type Settings } from '../../src/core/settings';

const good: Settings = {
  languages: ['en-GB', 'nl'],
  home: 'NL',
  fallback: ['IE', 'DE'],
  storeChange: 'never',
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
    ['nothing', undefined],
    ['null', null],
    ['a string', JSON.stringify(good)],
    ['a number', 1],
    ['a list', [good]],
    ['an empty object', {}],
    ['no languages', { ...good, languages: undefined }],
    ['an empty list of languages', { ...good, languages: [] }],
    ['languages as a string', { ...good, languages: 'en' }],
    ['a language that is not one', { ...good, languages: ['not a language!'] }],
    ['a language that is a number', { ...good, languages: ['en', 1] }],
    ['no home', { ...good, home: undefined }],
    ['an empty home', { ...good, home: '' }],
    ['a home that is a name', { ...good, home: 'Netherlands' }],
    ['a home that is a number', { ...good, home: 31 }],
    ['no fallback', { ...good, fallback: undefined }],
    ['fallback as a string', { ...good, fallback: 'IE' }],
    ['a fallback that is not a region', { ...good, fallback: ['IE', null] }],
    ['no store choice', { ...good, storeChange: undefined }],
    ['an unknown store choice', { ...good, storeChange: 'maybe' }],
  ])('refuses %s', (_, input) => {
    expect(parseSettings(input)).toBeUndefined();
  });
});
