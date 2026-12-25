import { parseRule, type Rule } from '../core/rule';

const files = import.meta.glob(['../../rules/*.json', '!../../rules/approved.json'], {
  eager: true,
  import: 'default',
});

/** The site rules in this build. */
export const rules: Rule[] = Object.values(files).flatMap((file) => {
  const parsed = parseRule(file);
  return parsed.ok ? [parsed.rule] : [];
});
