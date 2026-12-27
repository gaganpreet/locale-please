import * as v from 'valibot';
import { isLanguageTag } from './language-tag';
import { ruleFor } from './locate';
import { localesOf, type Rule } from './rule';

export interface Settings {
  /** In order of preference, BCP 47, may include a region: `['en-GB', 'nl']`. */
  languages: string[];
  /** A region code, such as `NL`. */
  home: string;
  /** Region codes, in order. */
  fallback: string[];
  storeChange: 'ask' | 'always' | 'never';
  /** Whether a label on the page offers what would change the store. */
  suggestions: boolean;
  /** Region codes to try last. Not stored: see `anywhere`. */
  others?: string[];
}

/** What the user answered for one site: switch without asking, or leave it alone. */
export type Answer = 'always' | 'off';
/** The answers, by rule id, or by host name for a site without a rule. */
export type Sites = Record<string, Answer>;

const region = v.pipe(v.string(), v.regex(/^([A-Z]{2}|[0-9]{3})$/));

const settingsSchema = v.object({
  languages: v.pipe(v.array(v.pipe(v.string(), v.check(isLanguageTag))), v.minLength(1)),
  home: region,
  // Without these there is still enough to go by.
  fallback: v.fallback(v.array(region), []),
  storeChange: v.fallback(v.picklist(['ask', 'always', 'never']), 'ask'),
  suggestions: v.fallback(v.boolean(), true),
});

/** Stored settings, or undefined when they cannot be used. */
export function parseSettings(input: unknown): Settings | undefined {
  const result = v.safeParse(settingsSchema, input);
  return result.success ? result.output : undefined;
}

/** Stored answers per site, leaving out what is not one. */
export function parseSites(input: unknown): Sites {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return {};
  return Object.fromEntries(
    Object.entries(input).filter(
      (entry): entry is [string, Answer] => entry[1] === 'always' || entry[1] === 'off',
    ),
  );
}

/**
 * The answers with those for a host under the rule that has the host. It may have had no
 * rule yet when the user answered.
 */
export function underRules(sites: Sites, rules: Rule[]): Sites {
  const moved: Sites = {};
  for (const [id, answer] of Object.entries(sites)) {
    const rule = id.includes('.') ? ruleFor(rules, `https://${id}/`) : undefined;
    const known = rule && (sites[rule.id] ?? moved[rule.id]);
    // Several hosts can have the same rule. "Off" is the one that must not get lost.
    if (!rule) moved[id] = answer;
    // Agreed to for a part of the site, where a rule covers all of it.
    else if (answer === 'always' && !rule.domains.includes(id)) continue;
    else if (!sites[rule.id] && known !== 'off') moved[rule.id] = answer;
  }
  return moved;
}

/**
 * Settings that accept the site of any region that `versions` names, those of the user's
 * languages first.
 */
export function anywhere(settings: Settings, versions: string[]): Settings {
  const others = [...settings.languages, ...versions]
    .map((tag) => new Intl.Locale(tag).region)
    .filter((region) => region !== undefined);
  return { ...settings, storeChange: 'always', others };
}

/** The settings as they are for a site with this answer. */
export const forSite = (settings: Settings, rule: Rule, answer?: Answer): Settings =>
  answer === 'always' ? anywhere(settings, rule.switches.flatMap(localesOf)) : settings;
