import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  authorization,
  metadata,
  pictures,
  privacyPolicy,
  // @ts-expect-error It is plain JavaScript, because the release runs it without a build.
} from '../../scripts/mozilla-store.mjs';

describe('the page in the Mozilla store', () => {
  it('has all that Mozilla asks for', () => {
    const { summary, description, support_email, categories, version } = metadata();
    expect(summary['en-US']).toMatch(/^[^\n]{20,250}$/);
    expect(description['en-US']).toMatch(/^Websites [\s\S]+ supported pages\.$/);
    expect(support_email['en-US']).toMatch(/^\S+@\S+$/);
    expect(categories).toHaveLength(1);
    expect(version.approval_notes).toContain('pnpm build:firefox');
  });

  it('has a privacy policy without headings', () => {
    expect(privacyPolicy()).toMatch(/^For the browser extension/);
    expect(privacyPolicy()).toContain('\n**Limited use**\n');
    expect(privacyPolicy()).not.toMatch(/^#/m);
  });

  it('signs requests with the help of web-ext', async () => {
    const secret = 'not-a-real-secret-'.repeat(3);
    expect(await authorization('user:1:2', secret)).toMatch(
      /^JWT [\w-]+\.[\w-]+\.[\w-]+$/,
    );
    await expect(authorization('', '')).rejects.toThrow(/key is missing/);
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
