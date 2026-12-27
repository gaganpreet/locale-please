// What the settings mean for one site, for somebody who is in their home region.
import { type Choice, choose, chooseWithoutAsking, languageOf } from './choose';
import { localesOf, type Rule, type Switch } from './rule';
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

const BEST_FIRST = ['opens', 'asks', 'stays'];

/** Undefined when the site has no version for the home region. */
export function preview(
  rule: Rule,
  settings: Settings,
  answer?: Answer,
): Preview | undefined {
  // Each switch chooses among its own versions, often those of one country.
  const found = rule.switches
    .map((sw) => previewSwitch(sw, forSite(settings, rule, answer)))
    .filter((result) => result !== undefined)
    .sort((a, b) => BEST_FIRST.indexOf(a.result) - BEST_FIRST.indexOf(b.result))[0];
  return found && answer === 'off' ? { result: 'stays' } : found;
}

function previewSwitch(sw: Switch, settings: Settings): Preview | undefined {
  const versions = localesOf(sw);
  // With one store, every version is for every region.
  const { oneStore } = sw;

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

  const shown = (result: 'opens' | 'asks', choice: Choice): Preview => ({
    result,
    to: choice.to,
    elsewhere: choice.storeChange,
  });
  const choice = choose(versions, current, settings, oneStore);
  if (choice && chooseWithoutAsking(versions, current, settings, oneStore)) {
    return shown('opens', choice);
  }
  if (settings.storeChange === 'never') return { result: 'stays' };
  const asked = choose(versions, current, anywhere(settings, versions), oneStore);
  return asked ? shown('asks', asked) : { result: 'stays' };
}
