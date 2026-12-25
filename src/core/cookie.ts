import { chooseWithoutAsking } from './choose';
import type { CookieSwitch } from './rule';
import type { Settings } from './settings';

const isField = (sw: CookieSwitch) => (part: string) => part.startsWith(`${sw.field}=`);

/** The part of a cookie that says which version: one field of it, or all of it. */
export function readValue(
  sw: CookieSwitch,
  cookie: string | undefined,
): string | undefined {
  if (!sw.field) return cookie;
  return cookie
    ?.split('&')
    .find(isField(sw))
    ?.slice(sw.field.length + 1);
}

/** The cookie with another value, or undefined when its field is not there to replace. */
export function writeValue(
  sw: CookieSwitch,
  cookie: string | undefined,
  value: string,
): string | undefined {
  if (!sw.field) return value;
  if (readValue(sw, cookie) === undefined) return undefined;
  const parts = cookie?.split('&') ?? [];
  parts[parts.findIndex(isField(sw))] = `${sw.field}=${value}`;
  return parts.join('&');
}

/** The locale that a value of the cookie stands for. Without one, the default. */
export function versionOf(
  sw: CookieSwitch,
  value: string | undefined,
): string | undefined {
  if (value === undefined) return sw.default;
  return Object.keys(sw.versions).find((locale) => sw.versions[locale] === value);
}

/** The cookie to write, or undefined to leave it as it is. */
export function cookieValue(
  sw: CookieSwitch,
  current: string | undefined,
  settings: Settings,
): string | undefined {
  const value = readValue(sw, current);
  // A field is never made up, and neither is the cookie that would hold it.
  if (sw.field && value === undefined) return undefined;
  const from = versionOf(sw, value);
  // A value that the rule does not know may hold choices of the user.
  if (value !== undefined && from === undefined) return undefined;

  const locales = Object.keys(sw.versions);
  const to = chooseWithoutAsking(locales, from, settings, sw.oneStore);
  const next = to === undefined ? undefined : sw.versions[to];
  return next === undefined ? undefined : writeValue(sw, current, next);
}
