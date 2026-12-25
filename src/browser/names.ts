// Names of languages and regions, in the language of the interface.

const UI = ['en'];
const languages = new Intl.DisplayNames(UI, {
  type: 'language',
  languageDisplay: 'standard',
  fallback: 'none',
});
const regions = new Intl.DisplayNames(UI, { type: 'region', fallback: 'none' });

export const languageName = (tag: string) => languages.of(tag) ?? tag;
export const regionName = (code: string) => regions.of(code) ?? code;

/** The language of a locale, without its region. */
export function languageOfVersion(tag: string): string {
  const { language, script } = new Intl.Locale(tag);
  return languageName(script ? `${language}-${script}` : language);
}

/** The flag of a country, which some systems show as its two letters. */
export const flag = (code: string) =>
  /^[A-Z]{2}$/.test(code)
    ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0)))
    : '';

/** What to call the site that has a version. */
export function siteName(tag: string): string {
  const { region } = new Intl.Locale(tag);
  return region ? `${regionName(region)} site` : 'international site';
}

const letters = [...'abcdefghijklmnopqrstuvwxyz'];
const pairs = letters.flatMap((a) => letters.map((b) => a + b));
// Leaves out codes that have been replaced by another.
const isCurrent = (tag: string) => Intl.getCanonicalLocales(tag)[0] === tag;

export function allLanguages(): string[] {
  // Chinese has two ways of writing, and Filipino only a three letter code.
  return pairs
    .filter((code) => code !== 'zh' && isCurrent(code) && languages.of(code))
    .concat('fil', 'zh-Hans', 'zh-Hant');
}

export function allRegions(): string[] {
  // Private use codes and groups of countries are not places to live.
  const notRegions = /^(Q.|X[^K]|ZZ|EU|EZ|UN)$/;
  return pairs
    .map((code) => code.toUpperCase())
    .filter(
      (code) => !notRegions.test(code) && isCurrent(`und-${code}`) && regions.of(code),
    );
}
