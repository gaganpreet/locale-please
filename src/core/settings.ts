export interface Settings {
  /** In order of preference, BCP 47, may include a region: `['en-GB', 'nl']`. */
  languages: string[];
  /** A region code, such as `NL`. */
  home: string;
  /** Region codes, in order. */
  fallback: string[];
  storeChange: 'ask' | 'always' | 'never';
}
