// For a site without a rule: the versions that the page itself lists (`hreflang`).
import { choose, languageOf } from './choose';
import { isPrivatePage } from './compile';
import { isLanguageTag } from './language-tag';
import type { Offer } from './offer';
import { anywhere, type Settings } from './settings';

/** What a page says about itself, as it was written there. */
export interface PageHead {
  /** The language of the page. */
  lang: string;
  links: { lang: string; address: string }[];
}

const withoutFragment = (url: string) => url.split('#', 1)[0] ?? '';

export const samePage = (a: string | undefined, b: string | undefined) =>
  a !== undefined && b !== undefined && withoutFragment(a) === withoutFragment(b);

/** The languages that the page at `url` says it is in. More than one if it is unclear. */
export function languagesOf({ lang, links }: PageHead, url: string): string[] {
  const own = links.filter((link) => samePage(link.address, url));
  // "x-default" is well-formed for some browsers, and not a language.
  return [lang, ...own.map((link) => link.lang)].filter(
    (tag) => isLanguageTag(tag) && !/^x-/i.test(tag),
  );
}

export const speaks = (languages: string[], wanted: string) =>
  languages.some(
    (tag) => languageOf(new Intl.Locale(tag)) === languageOf(new Intl.Locale(wanted)),
  );

/**
 * The version that suits the user better than the page at `url`. The regions only put
 * the versions in order: many sites name a region that says nothing about the store.
 */
export function linkedVersion(
  head: PageHead,
  url: string,
  settings: Settings,
): (Offer & { was: string }) | undefined {
  const [was, ...others] = languagesOf(head, url);
  if (was === undefined || isPrivatePage(url)) return undefined;

  const versions = new Map<string, string>();
  for (const { lang, address } of head.links) {
    if (!isLanguageTag(lang) || /^x-/i.test(lang)) continue;
    if (!address.startsWith('https://') || isPrivatePage(address)) continue;
    const tag = new Intl.Locale(lang).toString();
    if (!versions.has(tag)) versions.set(tag, address);
  }

  const tags = [...versions.keys()];
  const open = anywhere(settings, tags);
  const from = (tag: string) => {
    const locale = new Intl.Locale(tag);
    // Without a region, the page is taken to be for where the user lives.
    const region = locale.region ?? settings.home;
    return choose(tags, new Intl.Locale(locale, { region }).toString(), open);
  };
  const to = from(was)?.to;
  const address = versions.get(to ?? '');
  if (to === undefined || address === undefined || samePage(address, url)) {
    return undefined;
  }
  // If anything says that the page is fine already, it is.
  return others.every((tag) => from(tag)) ? { to, address, was } : undefined;
}
