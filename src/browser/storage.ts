import { browser } from 'wxt/browser';
import { parseSettings, type Settings } from '../core/settings';

export interface Stored {
  settings: Settings | undefined;
  paused: boolean;
  /** Ids of the rules that are never applied. */
  off: string[];
}

export async function load(): Promise<Stored> {
  const stored = await browser.storage.local.get(['settings', 'paused', 'off']);
  return {
    settings: parseSettings(stored.settings),
    paused: stored.paused === true,
    off: Array.isArray(stored.off) ? stored.off : [],
  };
}

export const save = (values: Partial<Stored>) => browser.storage.local.set(values);
