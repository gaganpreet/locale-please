// What the user is asked about: a switch that is left out only because it would change
// the store, also to one in a region that the user did not list. It is read from the redirect rules themselves, so that excepted pages, the
// longest match and the priorities are the same as in the browser.
import { compile, type UrlRule } from './compile';
import { ruleFor, versionAt } from './locate';
import { localesOf, type Rule } from './rule';
import { anywhere, type Settings } from './settings';

export interface Offer {
  /** The locale on offer. */
  to: string;
  address: string;
}

type Redirect = Extract<UrlRule['action'], { type: 'redirect' }>['redirect'];
type Transform = Extract<Redirect, { transform: unknown }>['transform'];

/** Changes the query of an https address, keeping the other parameters as they are. */
function transformed(url: string, { queryTransform }: Transform): string {
  const [, start = '', query = '', fragment = ''] =
    /^https?:([^?#]*)(?:\?([^#]*))?(.*)$/i.exec(url) ?? [];
  const { addOrReplaceParams = [], removeParams = [] } = queryTransform;
  const nameOf = (part: string) => part.split('=', 1)[0] ?? '';
  let parts = query
    .split('&')
    .filter((part) => part !== '' && !removeParams.includes(nameOf(part)));
  for (const { key, value } of addOrReplaceParams) {
    const pair = `${key}=${encodeURIComponent(value)}`;
    if (parts.some((part) => nameOf(part) === key)) {
      parts = parts.map((part) => (nameOf(part) === key ? pair : part));
    } else {
      parts.push(pair);
    }
  }
  return `https:${start}${parts.length ? `?${parts.join('&')}` : ''}${fragment}`;
}

/** Where rules from `compile` for one site send this address of that site. */
function redirectTarget(rules: UrlRule[], url: string): string | undefined {
  let top: { rule: UrlRule; regex: RegExp } | undefined;
  for (const rule of rules) {
    const regex = new RegExp(rule.condition.regexFilter, 'i');
    if ((!top || rule.priority > top.rule.priority) && regex.test(url)) {
      top = { rule, regex };
    }
  }
  if (top?.rule.action.type !== 'redirect') return undefined;
  const { redirect } = top.rule.action;
  if ('transform' in redirect) return transformed(url, redirect.transform);
  const match = top.regex.exec(url);
  if (!match) return undefined;
  // "\1" stands for a group, and "\\" for a backslash.
  const replaced = redirect.regexSubstitution.replace(/\\(\d|\\)/g, (_, next: string) =>
    next === '\\' ? next : (match[Number(next)] ?? ''),
  );
  return replaced + url.slice(match[0].length);
}

export function offer(
  rule: Rule,
  address: string,
  settings: Settings,
): Offer | undefined {
  if (ruleFor([rule], address) !== rule) return undefined;
  if (redirectTarget(compile([rule], settings), address) !== undefined) return undefined;

  const open = anywhere(settings, rule.switches.flatMap(localesOf));
  const target = redirectTarget(compile([rule], open), address);
  if (target === undefined) return undefined;
  const to = versionAt(rule, target);
  return to === undefined ? undefined : { to, address: target };
}
