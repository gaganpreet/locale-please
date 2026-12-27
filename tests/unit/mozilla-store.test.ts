import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error It is plain JavaScript, because the release runs it without a build.
import { metadata, pictures } from '../../scripts/mozilla-store.mjs';

describe('the page in the Mozilla store', () => {
  it('has all that Mozilla asks for', () => {
    const { summary, description, categories, version } = metadata();
    expect(summary['en-US']).toMatch(/^[^\n]{20,250}$/);
    expect(description['en-US']).toMatch(/^Websites[\s\S]+locale-please$/);
    expect(categories).toHaveLength(1);
    expect(version.approval_notes).toContain('pnpm build:firefox');
  });

  it('has pictures that exist', () => {
    expect(pictures()).toHaveLength(3);
    for (const { file, caption } of pictures()) {
      expect(existsSync(new URL(`../../assets/store/${file}`, import.meta.url))).toBe(
        true,
      );
      expect(caption).toMatch(/\.$/);
    }
  });
});
