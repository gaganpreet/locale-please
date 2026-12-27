import { describe, expect, it } from 'vitest';
import type { Place } from '../../src/browser/answers';
import { offerText } from '../../src/browser/offer-text';

const host = { host: 'shop.example' };

describe('offerText', () => {
  it.each<[string, Place | undefined, string, string | undefined, string]>([
    ['en-IE', 'country', 'Read in English', 'Ireland site', 'en'],
    ['pt-BR', 'country', 'Ler em português', 'Brasil', 'pt'],
    ['pt-BR', host, 'Ler em português', 'shop.example', 'pt'],
    ['de', undefined, 'Auf Deutsch lesen', undefined, 'de'],
    ['zh-TW', undefined, '閱讀繁體中文', undefined, 'zh-Hant'],
    ['zh-CN', undefined, '阅读简体中文', undefined, 'zh-Hans'],
    // Without a phrase of its own.
    ['is-IS', 'country', 'Read in Icelandic', 'Iceland site', 'en'],
  ])('%s', (to, place, text, site, lang) => {
    expect(offerText(to, place)).toEqual({ text, site, lang });
  });
});
