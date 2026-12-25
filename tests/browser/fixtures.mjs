// The visitor and the addresses that the site tests share. All sites are in rules/.

/** Reads English, lives in the Netherlands, and accepts the Irish shop. */
export const ENGLISH = {
  languages: ['en'],
  home: 'NL',
  fallback: ['IE'],
  storeChange: 'always',
};
export const DUTCH = { ...ENGLISH, languages: ['nl'] };
/** The same visitor, who is asked before another country's site is opened. */
export const ASK = { ...ENGLISH, storeChange: 'ask' };

// English exists only as the Irish shop, so switching changes the store.
export const GODADDY_NL = 'https://www.godaddy.com/nl/domains';
export const GODADDY_EN = 'https://www.godaddy.com/en/domains';
export const APPLE_NL = 'https://www.apple.com/nl/iphone/';

/** A page that no rule knows. */
export const ELSEWHERE = 'https://start.example/';

export const ikea = (language, rest = 'x') =>
  `https://www.ikea.com/nl/${language}/${rest}`;
export const NETFLIX_NL = 'https://www.netflix.com/nl/title/1';
export const NETFLIX_EN = 'https://www.netflix.com/nl-en/title/1';
