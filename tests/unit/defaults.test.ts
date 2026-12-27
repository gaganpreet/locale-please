import { describe, expect, it } from 'vitest';
import { onceEach, regionOfTimeZone } from '../../src/browser/defaults';

describe('regionOfTimeZone', () => {
  it.each([
    ['Europe/Amsterdam', 'NL'],
    ['Europe/Dublin', 'IE'],
    ['America/Chicago', 'US'],
    ['UTC', undefined],
  ])('%s', (timeZone, region) => {
    expect(regionOfTimeZone(timeZone)).toBe(region);
  });
});

describe('onceEach', () => {
  it.each([
    [
      ['pt-BR', 'pt', 'en-US', 'en'],
      ['pt-BR', 'en-US'],
    ],
    [
      ['zh-TW', 'zh-CN', 'zh'],
      ['zh-TW', 'zh-CN'],
    ],
    [['nl'], ['nl']],
  ])('%j', (tags, once) => {
    expect(onceEach(tags)).toEqual(once);
  });
});
