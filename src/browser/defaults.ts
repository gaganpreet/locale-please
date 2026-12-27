// The settings of a new user, so that the extension works without setting it up.
import { languageOf } from '../core/choose';
import { isLanguageTag } from '../core/language-tag';
import type { Settings } from '../core/settings';
import { allRegions } from './names';

/** The region that a time zone belongs to, if it belongs to one. */
export function regionOfTimeZone(timeZone: string): string | undefined {
  return allRegions().find((region) => {
    // Not in the types of TypeScript yet.
    const locale = new Intl.Locale(`und-${region}`) as Intl.Locale & {
      getTimeZones?: () => string[] | undefined;
    };
    return locale.getTimeZones?.()?.includes(timeZone);
  });
}

/** Browsers list a language with and without its region. The first says it all. */
export function onceEach(tags: string[]): string[] {
  const languages = tags.map((tag) => languageOf(new Intl.Locale(tag)));
  return tags.filter((_, i) => languages.indexOf(languages[i] ?? '') === i);
}

/** Without a home region, or without languages, when the browser does not tell. */
export function defaultSettings(): Settings {
  const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
  return {
    languages: onceEach(navigator.languages.filter(isLanguageTag)),
    home: regionOfTimeZone(timeZone) ?? '',
    fallback: [],
    storeChange: 'ask',
    suggestions: true,
  };
}
