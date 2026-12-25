// What the settings mean for one site, for somebody who is in their home region.
import { type Choice, choose, chooseWithoutAsking, languageOf } from './choose';
import { localesOf, type Rule } from './rule';
import { type Answer, anywhere, forSite, type Settings } from './settings';

export type Preview =
  | { result: 'stays' }
  | {
      result: 'opens' | 'asks';
      /** The locale that would be opened. */
      to: string;
      /** Whether that is in another region. */
      elsewhere: boolean;
    };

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

  const shown = (result: 'opens' | 'asks', choice: Choice): Preview => ({
    result,
    to: choice.to,
    elsewhere: choice.storeChange,
  });
  const own = forSite(settings, rule, answer);
  const choice = choose(versions, current, own, oneStore);
  if (choice && chooseWithoutAsking(versions, current, own, oneStore)) {
    return shown('opens', choice);
  }
  if (own.storeChange === 'never') return { result: 'stays' };
  const asked = choose(versions, current, anywhere(own, rule), oneStore);
  return asked ? shown('asks', asked) : { result: 'stays' };
}
