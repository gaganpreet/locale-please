import { describe, expect, it } from 'vitest';
import { isLanguageTag } from '../../src/core/language-tag';

describe('isLanguageTag', () => {
  it.each(['en', 'en-IE', 'zh-Hant-TW', 'es-419'])('accepts %s', (tag) => {
    expect(isLanguageTag(tag)).toBe(true);
  });

  it.each(['', 'e', 'en_IE', 'en-', 'english language'])('rejects "%s"', (tag) => {
    expect(isLanguageTag(tag)).toBe(false);
  });
});
