import { chooseWithoutAsking } from './choose';
import type { CookieSwitch } from './rule';
import type { Settings } from './settings';

/** The value to write to the cookie, or undefined to leave it as it is. */
export function cookieValue(
  sw: CookieSwitch,
  current: string | undefined,
  settings: Settings,
): string | undefined {
  const locales = Object.keys(sw.versions);
  const from = locales.find((locale) => sw.versions[locale] === current);
  // A value that the rule does not know may hold choices of the user.
  if (current !== undefined && from === undefined) return undefined;

  const to = chooseWithoutAsking(locales, from, settings, sw.oneStore);
  return to === undefined ? undefined : sw.versions[to];
}
