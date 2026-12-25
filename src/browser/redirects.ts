import { browser } from 'wxt/browser';
import { compile, type UrlRule } from '../core/compile';
import { queue } from './queue';
import { rules } from './rules';
import { load } from './storage';

const inOrder = queue();

async function supported(compiled: UrlRule[]): Promise<UrlRule[]> {
  const checks = await Promise.all(
    compiled.map(({ condition, action }) =>
      browser.declarativeNetRequest.isRegexSupported({
        regex: condition.regexFilter,
        isCaseSensitive: false,
        requireCapturing:
          action.type === 'redirect' && 'regexSubstitution' in action.redirect,
      }),
    ),
  );
  return compiled.filter((_, i) => checks[i]?.isSupported);
}

async function replaceRules() {
  const { settings, paused, off } = await load();
  const wanted =
    settings && !paused
      ? compile(
          rules.filter((rule) => !off.includes(rule.id)),
          settings,
        )
      : [];
  const old = await browser.declarativeNetRequest.getDynamicRules();
  const replaceWith = (compiled: UrlRule[]) =>
    browser.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: old.map((rule) => rule.id),
      addRules: compiled.map((rule, i) => ({ ...rule, id: i + 1 })),
    });

  try {
    await replaceWith(wanted);
  } catch (error) {
    console.warn('Leaving out the rules that this browser does not support.', error);
    await replaceWith(await supported(wanted));
  }
}

/** Brings the browser's redirect rules in line with what is stored. */
export const syncRedirects = () => inOrder(replaceRules);
