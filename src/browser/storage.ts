import { browser } from 'wxt/browser';
import { parseSettings, parseSites, type Settings, type Sites } from '../core/settings';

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
    sites: parseSites(stored.sites),
  };
}

export const save = (values: Partial<Stored>) => browser.storage.local.set(values);
