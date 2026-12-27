import { browser } from 'wxt/browser';
import {
  parseSettings,
  parseSites,
  type Settings,
  type Sites,
  underRules,
} from '../core/settings';
import { rules } from './rules';

export interface Stored {
  settings: Settings | undefined;
  paused: boolean;
  sites: Sites;
}

export async function load(): Promise<Stored> {
  const stored = await browser.storage.local.get(['settings', 'paused', 'sites']);
  return {
    settings: parseSettings(stored.settings),
    paused: stored.paused === true,
    sites: underRules(parseSites(stored.sites), rules),
  };
}

/** Whether there are settings, also if this version cannot use them. */
export const hasSettings = async () =>
  (await browser.storage.local.get('settings')).settings != null;

export const save = (values: Partial<Stored>) => browser.storage.local.set(values);
