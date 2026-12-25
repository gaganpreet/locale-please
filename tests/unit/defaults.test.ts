import { describe, expect, it } from 'vitest';
import { regionOfTimeZone } from '../../src/browser/defaults';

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
