// The core names no country and no language: all of that comes from data.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const dir = new URL('../../src/core/', import.meta.url);

const letters = [...'abcdefghijklmnopqrstuvwxyz'];
const codes = letters.flatMap((a) => letters.map((b) => a + b));

function namesOf(type: 'region' | 'language', all: string[]): string[] {
  const names = new Intl.DisplayNames(['en'], { type, fallback: 'none' });
  return all.flatMap((code) => names.of(code) ?? []);
}
const regions = codes.map((code) => code.toUpperCase()).filter((code) => code !== 'ZZ');
const names = [...namesOf('region', regions), ...namesOf('language', codes)].filter(
  (name) => name !== 'Unknown Region',
);

const forbidden: [string, RegExp][] = [
  [
    'a country or language name',
    new RegExp(`\\b(${names.map((n) => RegExp.escape(n)).join('|')})\\b`),
  ],
  ['a locale', /\b[a-z]{2,3}(-[A-Z][a-z]{3})?-([A-Z]{2})\b|\b[a-z]{2,3}-[A-Z][a-z]{3}\b/],
  // Bare codes that cannot be mistaken for words such as "on", "to" or "id".
  ['a language or region code', /(['"`])(en|nl|de|fr|es|pt|zh|ja|US|GB|NL|DE|FR|IE)\1/],
];

describe('src/core', () => {
  const files = readdirSync(dir).filter((file) => file.endsWith('.ts'));

  it.each(files)('%s is neutral', (file) => {
    const source = readFileSync(new URL(file, dir), 'utf8');
    // Examples in comments and error messages (in double quotes) are fine.
    const text = source.replace(
      /\/\*[\s\S]*?\*\/|^\s*\/\/.*$|\s\/\/ .*$|"[^"\n]*"/gm,
      '',
    );
    for (const [what, pattern] of forbidden) {
      expect(text.match(pattern)?.[0], what).toBeUndefined();
    }
  });
});
