// Which version is picked from what a page lists. The lists are those of real sites.
import { describe, expect, it } from 'vitest';
import { linkedVersion, type PageHead } from '../../src/core/links';
import type { Settings } from '../../src/core/settings';

const settings: Settings = {
  languages: ['en'],
  home: 'NL',
  fallback: [],
  storeChange: 'ask',
  suggestions: true,
};
const PAGE = 'https://shop.example/nl/fiets?id=1';
const at = (lang: string) => `https://shop.example/${lang}/bike`;
const head = (lang: string, ...tags: string[]): PageHead => ({
  lang,
  links: tags.map((tag) => ({ lang: tag, address: at(tag) })),
});
const pick = (page: PageHead, more: Partial<Settings> = {}, url = PAGE) =>
  linkedVersion(page, url, { ...settings, ...more })?.to;

describe('linkedVersion', () => {
  it('gives the version, its address, and what the page is in', () => {
    expect(linkedVersion(head('nl-NL', 'nl', 'en'), PAGE, settings)).toEqual({
      to: 'en',
      address: at('en'),
      was: 'nl-NL',
      store: false,
    });
  });

  it('trusts a region only next to another one', () => {
    const store = (...tags: string[]) =>
      linkedVersion(head('nl', ...tags), PAGE, settings)?.store;
    expect(store('en-GB', 'nl-NL')).toBe(false);
    expect(store('en-GB', 'en-US')).toBe(true);
    expect(store('en', 'en-US', 'en-GB')).toBe(false);
  });

  it.each<[string, PageHead, Partial<Settings>, string | undefined]>([
    ['home region first', head('nl', 'en', 'en-DE', 'en-NL'), {}, 'en-NL'],
    ['then a preferred region', head('nl', 'en', 'en-IE'), { fallback: ['IE'] }, 'en-IE'],
    ['then no region', head('nl', 'en-AE', 'en'), {}, 'en'],
    ['the only one, whatever its region', head('nl', 'nl', 'en-GB'), {}, 'en-GB'],
    ['region of the language', head('nl', 'en-AE', 'en-US', 'en-GB'), {}, 'en-US'],
    [
      'region the user reads',
      head('nl', 'en-US', 'en-GB'),
      { languages: ['en-GB'] },
      'en-GB',
    ],
    ['lower case', head('nl', 'en-nl'), {}, 'en-NL'],
    [
      'a better language than the page',
      head('nl', 'de', 'en'),
      { languages: ['en', 'nl'] },
      'en',
    ],
    [
      'a page in the best language',
      head('nl', 'en'),
      { languages: ['nl', 'en'] },
      undefined,
    ],
    ['the same language elsewhere', head('en-US', 'en-NL'), {}, undefined],
    ['nothing in the language', head('nl', 'de', 'x-default'), {}, undefined],
    ['a page that does not say its language', head('', 'en'), {}, undefined],
    ['a page with a wrong tag', head('not a tag', 'en'), {}, undefined],
    [
      'also when stores are never changed',
      head('nl', 'en-GB'),
      { storeChange: 'never' },
      'en-GB',
    ],
  ])('%s', (_name, page, more, expected) => {
    expect(pick(page, more)).toBe(expected);
  });

  it('believes the list where the page says it is this one', () => {
    const links = [
      { lang: 'en', address: PAGE },
      { lang: 'en-GB', address: at('en-GB') },
    ];
    // English page that forgot to change its "lang".
    expect(pick({ lang: 'nl', links })).toBeUndefined();
    // Without any "lang".
    const own = [{ lang: 'nl', address: `${PAGE}#top` }, ...links.slice(1)];
    expect(pick({ lang: '', links: own })).toBe('en-GB');
  });

  it('leaves out addresses that are not to be opened', () => {
    const to = (address: string) =>
      pick({ lang: 'nl', links: [{ lang: 'en', address }] });
    expect(to('http://shop.example/en')).toBeUndefined();
    expect(to('javascript:alert(1)')).toBeUndefined();
    expect(to('https://shop.example/en/login')).toBeUndefined();
    expect(to(`${PAGE}#en`)).toBeUndefined();
  });

  it('leaves login and payment pages alone', () => {
    expect(
      pick(head('nl', 'en'), {}, 'https://shop.example/nl/checkout'),
    ).toBeUndefined();
  });
});
