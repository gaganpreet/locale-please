import * as v from 'valibot';
import { isLanguageTag } from './language-tag';

export interface Settings {
  /** In order of preference, BCP 47, may include a region: `['en-GB', 'nl']`. */
  languages: string[];
  /** A region code, such as `NL`. */
  home: string;
  /** Region codes, in order. */
  fallback: string[];
  storeChange: 'ask' | 'always' | 'never';
}

const region = v.pipe(v.string(), v.regex(/^([A-Z]{2}|[0-9]{3})$/));

const settingsSchema = v.object({
  languages: v.pipe(v.array(v.pipe(v.string(), v.check(isLanguageTag))), v.minLength(1)),
  home: region,
  fallback: v.array(region),
  storeChange: v.picklist(['ask', 'always', 'never']),
});

/** Stored settings, or undefined when they cannot be used. */
export function parseSettings(input: unknown): Settings | undefined {
  const result = v.safeParse(settingsSchema, input);
  return result.success ? result.output : undefined;
}
