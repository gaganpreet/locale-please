import { describe, expect, it } from 'vitest';
import type { UrlRule } from '../../src/core/compile';
import { applyRules } from './dnr';

function rule(regexFilter: string, action: UrlRule['action'], priority = 1): UrlRule {
  return {
    priority,
    condition: {
      regexFilter,
      requestDomains: ['example.com'],
      resourceTypes: ['main_frame'],
      requestMethods: ['get'],
    },
    action,
  };
}
const to = (regexSubstitution: string): UrlRule['action'] => ({
  type: 'redirect',
  redirect: { regexSubstitution },
});

describe('the declarativeNetRequest helper', () => {
  it('replaces the match, ignoring case, and carries the fragment over', () => {
    const rules = [
      rule('^https?://www\\.example\\.com/a(/|$)', to('https://www.example.com/b\\1')),
    ];
    expect(applyRules(rules, 'http://WWW.EXAMPLE.COM/A/x?q=1#top')).toBe(
      'https://www.example.com/b/x?q=1#top',
    );
  });

  it('matches requestDomains and their subdomains only', () => {
    const rules = [rule('^https://[^/]+/$', to('https://example.com/x'))];
    expect(applyRules(rules, 'https://a.example.com/')).toBe('https://example.com/x');
    expect(applyRules(rules, 'https://badexample.com/')).toBeUndefined();
  });

  it('lets the highest priority win, and allow beat redirect at equal priority', () => {
    const redirect = rule('^https://', to('https://example.org/'), 2);
    expect(
      applyRules(
        [redirect, rule('^https://', { type: 'allow' }, 2)],
        'https://example.com/',
      ),
    ).toBeUndefined();
    expect(
      applyRules(
        [redirect, rule('^https://', { type: 'allow' }, 1)],
        'https://example.com/',
      ),
    ).toBeDefined();
  });

  it('adds, replaces and removes query parameters without recoding the others', () => {
    const rules = [
      rule('^https://', {
        type: 'redirect',
        redirect: {
          transform: {
            scheme: 'https',
            queryTransform: {
              addOrReplaceParams: [{ key: 'b', value: '2' }],
              removeParams: ['c'],
            },
          },
        },
      }),
    ];
    expect(applyRules(rules, 'https://example.com/?a=x%20y&c=3&b=1#f')).toBe(
      'https://example.com/?a=x%20y&b=2#f',
    );
  });

  it.each(['a(?=b)', 'a(?!b)', '(?<=a)b', '(?<!a)b', '(a)\\1'])(
    'refuses %s, which RE2 does not support',
    (pattern) => {
      expect(() => applyRules([rule(pattern, to('x'))], 'https://example.com/')).toThrow(
        /RE2/,
      );
    },
  );
});
