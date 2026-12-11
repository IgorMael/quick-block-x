import { browser } from 'wxt/browser';
import { sleep } from '../lib/queue';

const X_URL_PATTERNS = ['https://x.com/*', 'https://twitter.com/*'];

interface EnsureTab {
  tabId: number;
  created: boolean;
}

interface TabPing {
  ready?: boolean;
  hasAuth?: boolean;
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener(
    (message: Record<string, unknown>, _sender, sendResponse) => {
      switch (message?.type) {
        case 'QB_EXPORT_START':
          void exportAll().then(sendResponse);
          return true;
        case 'QB_IMPORT_START':
          void importAll(message).then(sendResponse);
          return true;
        case 'QB_UNBLOCK':
          void unblockId(String(message.id ?? '')).then(sendResponse);
          return true;
        case 'QB_OPEN_OPTIONS':
          void browser.tabs.create({ url: browser.runtime.getURL('/options.html') });
          return undefined;
        default:
          return undefined;
      }
    },
  );
});

async function ensureXTab(): Promise<EnsureTab | null> {
  const tabs = await browser.tabs.query({ url: X_URL_PATTERNS });
  const existing = tabs.find((tab) => typeof tab.id === 'number');
  if (existing?.id !== undefined) return { tabId: existing.id, created: false };

  const tab = await browser.tabs.create({ url: 'https://x.com/home', active: false });
  if (tab.id === undefined) return null;
  return { tabId: tab.id, created: true };
}

async function ping(tabId: number): Promise<TabPing | null> {
  try {
    return (await browser.tabs.sendMessage(tabId, { type: 'QB_PING' })) as TabPing;
  } catch {
    return null;
  }
}

async function waitForContent(tabId: number, timeoutMs = 20_000, needAuth = false): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const result = await ping(tabId);
    if (result?.ready && (!needAuth || result.hasAuth)) return true;
    await sleep(400);
  }
  return false;
}

async function exportAll(): Promise<Record<string, unknown>> {
  const ensured = await ensureXTab();
  if (!ensured) return { ok: false, error: 'no-tab' };

  try {
    if (!(await waitForContent(ensured.tabId, 25_000, true))) {
      return { ok: false, error: 'not-ready' };
    }
    return (await browser.tabs.sendMessage(ensured.tabId, { type: 'QB_EXPORT' })) as Record<
      string,
      unknown
    >;
  } finally {
    if (ensured.created) await browser.tabs.remove(ensured.tabId).catch(() => undefined);
  }
}

async function waitForHandle(tabId: number, handle: string, timeoutMs: number): Promise<string | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const result = (await browser.tabs.sendMessage(tabId, {
        type: 'QB_LOOKUP',
        handle,
      })) as { id?: string | null } | undefined;
      if (result?.id) return String(result.id);
    } catch {
      /* tab still loading */
    }
    await sleep(500);
  }
  return null;
}

async function importAll(message: Record<string, unknown>): Promise<Record<string, unknown>> {
  const ids = (message.ids as string[] | undefined) ?? [];
  const handles = (message.handles as string[] | undefined) ?? [];
  const total = ids.length + handles.length;
  if (!total) return { ok: false, error: 'empty' };

  const ensured = await ensureXTab();
  if (!ensured) return { ok: false, error: 'no-tab' };

  let done = 0;
  let failed = 0;

  try {
    if (!(await waitForContent(ensured.tabId, 30_000, true))) {
      return { ok: false, error: 'not-ready' };
    }

    if (ids.length) {
      const result = (await browser.tabs.sendMessage(ensured.tabId, {
        type: 'QB_IMPORT_IDS',
        ids,
      })) as { done?: number; failed?: number } | undefined;
      done += Number(result?.done ?? 0);
      failed += Number(result?.failed ?? 0);
    }

    for (let index = 0; index < handles.length; index += 1) {
      const handle = handles[index];
      if (!handle) continue;
      browser.runtime
        .sendMessage({ type: 'QB_PROGRESS', done, failed, total, handle })
        .catch(() => undefined);

      try {
        // Fast path: resolve through typeahead without leaving the current tab.
        let id = await waitForHandle(ensured.tabId, handle, 8_000);

        let ready = true;
        if (!id) {
          await browser.tabs.update(ensured.tabId, { url: `https://x.com/${handle}` });
          ready = await waitForContent(ensured.tabId, 20_000, true);
          if (ready) id = await waitForHandle(ensured.tabId, handle, 9_000);
        }

        if (!ready) {
          failed += 1;
        } else {
          const result = id
            ? ((await browser.tabs.sendMessage(ensured.tabId, {
                type: 'QB_BLOCK_ID',
                id,
                handle,
              })) as { ok?: boolean } | undefined)
            : ((await browser.tabs.sendMessage(ensured.tabId, {
                type: 'QB_BLOCK_UI',
                handle,
              })) as { ok?: boolean } | undefined);
          if (result?.ok) done += 1;
          else failed += 1;
        }
      } catch {
        failed += 1;
      }

      browser.runtime
        .sendMessage({ type: 'QB_PROGRESS', done, failed, total, handle })
        .catch(() => undefined);
      await sleep(2500);
    }
  } finally {
    if (ensured.created) await browser.tabs.remove(ensured.tabId).catch(() => undefined);
  }

  return { ok: true, done, failed, total };
}

async function unblockId(id: string): Promise<Record<string, unknown>> {
  if (!id) return { ok: false, error: 'missing-id' };

  const ensured = await ensureXTab();
  if (!ensured) return { ok: false, error: 'no-tab' };

  try {
    if (!(await waitForContent(ensured.tabId, 20_000, true))) {
      return { ok: false, error: 'not-ready' };
    }
    return (await browser.tabs.sendMessage(ensured.tabId, {
      type: 'QB_UNBLOCK_ID',
      id,
    })) as Record<string, unknown>;
  } finally {
    if (ensured.created) await browser.tabs.remove(ensured.tabId).catch(() => undefined);
  }
}
