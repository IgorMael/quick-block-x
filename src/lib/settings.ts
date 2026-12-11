import { browser } from 'wxt/browser';
import { DEFAULTS, STORAGE } from './constants';

export interface Settings {
  hideBlockedTweets: boolean;
  toastMs: number;
  bulkDelayMs: number;
}

export const DEFAULT_SETTINGS: Settings = {
  hideBlockedTweets: DEFAULTS.hideBlockedTweets,
  toastMs: DEFAULTS.toastMs,
  bulkDelayMs: DEFAULTS.bulkDelayMs,
};

export interface BlockLogEntry {
  id: string;
  handle: string;
  at: number;
  source: 'tweet' | 'bulk' | 'import';
}

export async function getSettings(): Promise<Settings> {
  const stored = await browser.storage.local.get(STORAGE.settings);
  return { ...DEFAULT_SETTINGS, ...(stored[STORAGE.settings] as Partial<Settings> | undefined) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const settings = { ...(await getSettings()), ...patch };
  await browser.storage.local.set({ [STORAGE.settings]: settings });
  return settings;
}

export async function getLog(): Promise<BlockLogEntry[]> {
  const stored = await browser.storage.local.get(STORAGE.log);
  return (stored[STORAGE.log] as BlockLogEntry[] | undefined) ?? [];
}

export async function appendLog(entry: BlockLogEntry, cap = 1000): Promise<void> {
  const log = await getLog();
  log.unshift(entry);
  await browser.storage.local.set({ [STORAGE.log]: log.slice(0, cap) });
}

export async function removeLog(id: string): Promise<void> {
  const log = await getLog();
  await browser.storage.local.set({
    [STORAGE.log]: log.filter((entry) => entry.id !== id),
  });
}

export async function getCachedBlockedIds(): Promise<{ ids: string[]; at: number }> {
  const stored = await browser.storage.local.get(STORAGE.blockedIds);
  return (stored[STORAGE.blockedIds] as { ids: string[]; at: number } | undefined) ?? {
    ids: [],
    at: 0,
  };
}

export async function setCachedBlockedIds(ids: string[]): Promise<void> {
  await browser.storage.local.set({ [STORAGE.blockedIds]: { ids, at: Date.now() } });
}
