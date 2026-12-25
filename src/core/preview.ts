// What the settings mean for one site, for somebody who is in their home region.
import { choose, languageOf } from './choose';
import type { Rule, Switch } from './rule';
import { type Answer, forSite, type Settings } from './settings';

export type Preview =
  | { result: 'stays' }
  | {
      result: 'opens' | 'asks';
      /** The locale that would be opened. */
      to: string;
      /** Whether that is in another region. */
      elsewhere: boolean;
    };

function localesOf(sw: Switch): string[] {
  switch (sw.type) {
    case 'prefix':
    case 'suffix':
      return Object.keys(sw.versions);
    case 'pages':
      return sw.pages.flatMap((page) => Object.keys(page));
    case 'query':
      return [...Object.keys(sw.versions), ...(sw.default ? [sw.default] : [])];
    case 'cookie':
      // Not built yet, so it changes nothing.
      return [];
  }
}

/** Undefined when the site has no version for the home region. */
export function preview(
  rule: Rule,
  settings: Settings,
  answer?: Answer,
): Preview | undefined {
  const switches = rule.switches.filter((sw) => sw.type !== 'cookie');
  const versions = [...new Set(switches.flatMap(localesOf))];

  // With one store, every version is for every region.
  const oneStore = switches.every((sw) => sw.oneStore);

  const wanted = settings.languages.map((tag) => languageOf(new Intl.Locale(tag)));
  const rank = (tag: string) => {
    const at = wanted.indexOf(languageOf(new Intl.Locale(tag)));
    return at < 0 ? wanted.length : at;
  };
  // The version that the user likes least, to show what the extension does about it.
  const [current] = versions
    .filter((tag) => oneStore || new Intl.Locale(tag).region === settings.home)
    .sort((a, b) => rank(b) - rank(a));
  if (current === undefined) return undefined;
  if (answer === 'off') return { result: 'stays' };

  const own = forSite(settings, answer);
  const choice = choose(versions, current, own, oneStore);
  if (!choice) return { result: 'stays' };
  const asks = choice.storeChange && own.storeChange === 'ask';
  return {
    result: asks ? 'asks' : 'opens',
    to: choice.to,
    elsewhere: choice.storeChange,
  };
}
