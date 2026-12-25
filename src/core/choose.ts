import type { Settings } from './settings';

export interface Choice {
  to: string;
  storeChange: boolean;
}

interface Version {
  tag: string;
  locale: Intl.Locale;
}

/** Language plus script, so that the two ways of writing a language stay apart. */
export function languageOf(locale: Intl.Locale): string {
  const { language, script } = locale.maximize();
  return `${language}-${script}`;
}

function firstInRegions(versions: Version[], regions: (string | undefined)[]) {
  for (const region of regions) {
    const version = versions.find((v) => v.locale.region === region);
    if (version) return version;
  }
  return undefined;
}

/** For a site with one store, where regions are only dialects. */
function bestDialect(versions: Version[], settings: Settings) {
  const exact = settings.languages
    .map((tag) => versions.find((v) => v.tag === tag))
    .find((v) => v !== undefined);
  const regions = [settings.home, ...settings.fallback, undefined];
  return exact ?? firstInRegions(versions, regions) ?? versions[0];
}

/**
 * The version to go to from a page in `current`, or undefined to stay.
 * An unknown `current` counts as being in the home region.
 */
export function choose(
  versions: string[],
  current: string | undefined,
  settings: Settings,
  oneStore = false,
): Choice | undefined {
  const now = current === undefined ? undefined : new Intl.Locale(current);
  const region = now ? now.region : settings.home;
  const regions =
    settings.storeChange === 'never'
      ? [region]
      : [
          region,
          settings.home,
          ...settings.fallback,
          undefined,
          ...(settings.others ?? []),
        ];
  const all = versions.map((tag) => ({ tag, locale: new Intl.Locale(tag) }));

  for (const wanted of settings.languages) {
    const language = languageOf(new Intl.Locale(wanted));
    if (now && languageOf(now) === language) return undefined;

    const inLanguage = all.filter((v) => languageOf(v.locale) === language);
    const best = oneStore
      ? bestDialect(inLanguage, settings)
      : firstInRegions(inLanguage, regions);
    if (best) {
      return { to: best.tag, storeChange: !oneStore && best.locale.region !== region };
    }
  }
  return undefined;
}

/** `choose`, leaving out what the user has to be asked about first. */
export function chooseWithoutAsking(
  versions: string[],
  current: string | undefined,
  settings: Settings,
  oneStore?: boolean,
): string | undefined {
  const choice = choose(versions, current, settings, oneStore);
  if (choice?.storeChange && settings.storeChange === 'ask') return undefined;
  return choice?.to;
}
