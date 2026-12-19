import '../assets/content.css';
import { browser } from 'wxt/browser';
import { MSG, STORAGE } from '../lib/constants';
import { getActionGroup, getAuthor, getSlot } from '../lib/dom';
import type { BlockedRow } from '../lib/csv';
import { RateLimiter, SequentialQueue, sleep } from '../lib/queue';
import {
  appendLog,
  getCachedBlockedIds,
  getSettings,
  setCachedBlockedIds,
  type Settings,
} from '../lib/settings';

export default defineContentScript({
  matches: ['*://x.com/*', '*://twitter.com/*'],
  runAt: 'document_start',
  main() {
    void start();
  },
});

function makeBanIcon(): SVGSVGElement {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const path = document.createElementNS(namespace, 'path');
  path.setAttribute('fill', 'currentColor');
  path.setAttribute(
    'd',
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2c1.85 0 3.55.63 4.9 1.69L4.69 16.9A7.96 7.96 0 0 1 3.99 12c0-4.42 3.58-8 8.01-8Zm0 16c-1.85 0-3.55-.63-4.9-1.69L19.31 7.1A7.96 7.96 0 0 1 20.01 12c0 4.42-3.58 8-8.01 8Z',
  );
  svg.append(path);
  return svg;
}

type ButtonState = 'idle' | 'disabled' | 'busy' | 'error';
type Source = 'tweet' | 'bulk' | 'import';

class BlockError extends Error {
  constructor(
    public status: number,
    public detail?: string,
  ) {
    super(detail ?? 'block-failed');
  }
}

let settings: Settings;
let hasAuth = false;
let hasCsrf = false;
let blockedIds = new Set<string>();

const limiter = new RateLimiter(350, 15 * 60 * 1000);
const queue = new SequentialQueue();
const scanned = new WeakMap<Element, number>();
const injected = new WeakSet<Element>();
const authorCache = new WeakMap<Element, string>();
const visibleArticles = new WeakSet<Element>();
const observedArticles = new WeakSet<Element>();
const pendingCalls = new Map<number, (payload: Record<string, unknown>) => void>();

let callSeq = 0;
let refSeq = 0;
let scanFrame = 0;
let lastPath = '';
let booted = false;
let intersection: IntersectionObserver | null = null;

async function start(): Promise<void> {
  settings = await getSettings();
  const cache = await getCachedBlockedIds();
  blockedIds = new Set(cache.ids);

  document.addEventListener(MSG.reply, (event) => {
    const raw = (event as CustomEvent<string>).detail;
    if (typeof raw !== 'string') return;
    try {
      const payload = JSON.parse(raw) as Record<string, unknown>;
      const callback = pendingCalls.get(Number(payload.id));
      if (callback) {
        pendingCalls.delete(Number(payload.id));
        callback(payload);
      }
    } catch {
      /* ignore */
    }
  });

  document.addEventListener(MSG.event, (event) => {
    const raw = (event as CustomEvent<string>).detail;
    if (typeof raw !== 'string') return;
    try {
      const payload = JSON.parse(raw) as { type?: string; hasAuth?: boolean; hasCsrf?: boolean };
      if (payload.type === 'state') {
        const wasReady = hasAuth && hasCsrf;
        hasAuth = Boolean(payload.hasAuth);
        hasCsrf = Boolean(payload.hasCsrf);
        updateAllButtons();
        if (!wasReady && hasAuth && hasCsrf) {
          scheduleScan();
          decorateOpenMenus();
        }
      }
    } catch {
      /* ignore */
    }
  });

  browser.runtime.onMessage.addListener((message: Record<string, unknown>, _sender, sendResponse) => {
    switch (message?.type) {
      case 'QB_PING':
        sendResponse({ ready: true, hasAuth });
        return;
      case 'QB_EXPORT':
        void runExport(sendResponse);
        return true;
      case 'QB_IMPORT_IDS':
        void runImportIds((message.ids as string[]) ?? [], sendResponse);
        return true;
      case 'QB_LOOKUP':
        void lookupId(String(message.handle ?? ''), '').then((id) => sendResponse({ id }));
        return true;
      case 'QB_BLOCK_ID':
        void blockById(String(message.id ?? ''), String(message.handle ?? ''), 'import').then((result) =>
          sendResponse(result),
        );
        return true;
      case 'QB_UNBLOCK_ID':
        void unblockById(String(message.id ?? '')).then((result) => sendResponse(result));
        return true;
      case 'QB_BLOCK_UI':
        void bridgeCall('uiBlock', { handle: String(message.handle ?? '') }, 25_000)
          .then((result) => sendResponse(result))
          .catch(() => sendResponse({ ok: false, error: 'timeout' }));
        return true;
      case 'QB_OPEN_OPTIONS':
        sendResponse({ ready: true });
        return;
      default:
        return;
    }
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const next = changes[STORAGE.settings]?.newValue as Partial<Settings> | undefined;
    if (next) settings = { ...settings, ...next };
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}

function boot(): void {
  if (booted) return;
  booted = true;
  lastPath = location.pathname;

  intersection = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visibleArticles.add(entry.target);
        else visibleArticles.delete(entry.target);
      }
      if (entries.some((entry) => entry.isIntersecting)) scheduleScan();
    },
    { rootMargin: '400px 0px' },
  );

  // Runs on the next frame instead of a timer so a button dropped by an X
  // re-render is restored in the same visual update (no blink).
  const observer = new MutationObserver(() => scheduleScan());
  observer.observe(document.body, { childList: true, subtree: true });

  window.setInterval(() => {
    if (location.pathname === lastPath) return;
    lastPath = location.pathname;
    scheduleScan();
  }, 800);

  scheduleScan();
  void pollStatus();
  void refreshIds();
}

function scheduleScan(): void {
  if (scanFrame) return;
  scanFrame = requestAnimationFrame(() => {
    scanFrame = 0;
    scanAll();
    decorateOpenMenus();
  });
}

async function pollStatus(attempt = 0): Promise<void> {
  const result = await bridgeCall('status', {}, 3000).catch(() => null);
  if (result) {
    const wasReady = hasAuth && hasCsrf;
    hasAuth = Boolean(result.hasAuth);
    hasCsrf = Boolean(result.hasCsrf);
    updateAllButtons();
    if (hasAuth && hasCsrf) {
      if (!wasReady) {
        scheduleScan();
        decorateOpenMenus();
      }
      return;
    }
  }
  if (attempt < 30) window.setTimeout(() => void pollStatus(attempt + 1), 2000);
}

function bridgeCall(
  method: string,
  args: Record<string, unknown> = {},
  timeoutMs = 12_000,
): Promise<Record<string, unknown> & { ok?: boolean; userId?: string | null }> {
  const id = ++callSeq;
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pendingCalls.delete(id);
      reject(new Error('timeout'));
    }, timeoutMs);
    pendingCalls.set(id, (payload) => {
      window.clearTimeout(timer);
      resolve(payload);
    });
    document.dispatchEvent(
      new CustomEvent(MSG.call, { detail: JSON.stringify({ id, method, args }) }),
    );
  });
}

const getMessage = browser.i18n.getMessage as unknown as (
  key: string,
  substitutions?: string | string[],
) => string;

function t(key: string, substitutions?: string | string[]): string {
  try {
    return getMessage(key, substitutions) || key;
  } catch {
    return key;
  }
}

function scanAll(): void {
  if (!document.body || !hasAuth || !hasCsrf) return;

  for (const article of Array.from(document.querySelectorAll<HTMLElement>('article'))) {
    if (!observedArticles.has(article)) {
      observedArticles.add(article);
      intersection?.observe(article);
      // Articles already on screen at load may not emit an IO entry worth waiting for.
      const rect = article.getBoundingClientRect();
      if (rect.top < window.innerHeight + 400 && rect.bottom > -400) {
        visibleArticles.add(article);
      }
    }

    if (getSlot(article)) {
      injected.add(article);
      continue;
    }

    // Skip distant articles: measuring them is what disturbs X's rendering.
    if (!visibleArticles.has(article)) continue;

    const attempts = scanned.get(article) ?? 0;
    if (attempts > 60) continue;
    scanned.set(article, attempts + 1);

    const group = getActionGroup(article);
    if (!group) continue;

    let handle = authorCache.get(article);
    if (!handle) {
      const found = getAuthor(article, location.href);
      if (!found) continue;
      handle = found;
      authorCache.set(article, found);
    }

    injectButton(group, article, handle);
    injected.add(article);
  }
}

function injectButton(group: Element, article: HTMLElement, handle: string): void {
  const ref = `r${(++refSeq).toString(36)}`;
  article.dataset.qbRef = ref;

  const slot = document.createElement('div');
  slot.className = 'qb-slot';
  slot.dataset.qbSlot = '';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'qb-btn';
  button.dataset.qbBtn = '';
  button.append(makeBanIcon());
  const label = t('blockUser', [`@${handle}`]);
  button.setAttribute('aria-label', label);
  button.title = label;
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    void blockFromButton(button, article, handle, ref);
  });

  slot.append(button);
  group.append(slot);
  setButtonState(button, hasAuth && hasCsrf ? 'idle' : 'disabled');
}

function setButtonState(button: HTMLButtonElement, state: ButtonState): void {
  button.dataset.state = state;
  button.disabled = state === 'disabled' || state === 'busy';
}

function updateAllButtons(): void {
  for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-qb-btn]'))) {
    const state = button.dataset.state;
    if (hasAuth && hasCsrf && (state === 'disabled' || !state)) setButtonState(button, 'idle');
    if ((!hasAuth || !hasCsrf) && state === 'idle') setButtonState(button, 'disabled');
  }
}

async function lookupId(handle: string, ref: string): Promise<string | null> {
  const normalized = handle.replace(/^@/, '');
  if (!normalized) return null;
  const cached = await bridgeCall('lookup', { handle: normalized }, 5000).catch(() => null);
  if (cached?.userId) return String(cached.userId);

  const resolved = await bridgeCall('resolve', { handle: normalized, ref }, 8000).catch(() => null);
  if (resolved?.userId) return String(resolved.userId);

  const remote = await bridgeCall('resolveRemote', { handle: normalized }, 8000).catch(() => null);
  return remote?.userId ? String(remote.userId) : null;
}

async function blockFromButton(
  button: HTMLButtonElement,
  article: HTMLElement,
  handle: string,
  ref: string,
): Promise<void> {
  if (button.dataset.state === 'busy') return;
  setButtonState(button, 'busy');

  try {
    let id = await lookupId(handle, ref);
    let result: Record<string, unknown> | null;

    if (id) {
      result = await bridgeCall('block', { id }, 15_000);
    } else {
      result = await bridgeCall('uiBlock', { handle, ref }, 25_000);
      if (result?.ok) id = await lookupId(handle, ref).catch(() => null);
    }

    if (!result?.ok) {
      throw new BlockError(Number(result?.status ?? 0), String(result?.error ?? 'block-failed'));
    }

    const restore = hideAuthor(handle, article);
    if (id) {
      blockedIds.add(id);
      void appendLog({ id, handle, at: Date.now(), source: 'tweet' });
    }
    showUndoToast(handle, id, restore);
    void refreshIds();
  } catch (error) {
    setButtonState(button, 'error');
    showErrorToast(error);
    window.setTimeout(() => setButtonState(button, hasAuth && hasCsrf ? 'idle' : 'disabled'), 3000);
  }
}

function hideAuthor(handle: string, origin: HTMLElement | null): () => void {
  const lower = handle.toLowerCase();
  const hidden: HTMLElement[] = [];
  const placeholders: HTMLElement[] = [];
  const isStatusPage = /^\/[^/]+\/status\/\d+/.test(location.pathname);

  const targets =
    origin && origin.closest('article') !== origin
      ? [origin]
      : Array.from(document.querySelectorAll<HTMLElement>('article')).filter(
          (article) =>
            article.closest('article') === article &&
            (getAuthor(article, location.href) ?? '').toLowerCase() === lower,
        );

  for (const article of targets) {
    if (isStatusPage) {
      const placeholder = document.createElement('div');
      placeholder.className = 'qb-placeholder';
      placeholder.textContent = t('blockedPlaceholder', [`@${handle}`]);
      article.after(placeholder);
      placeholders.push(placeholder);
    }
    article.style.display = 'none';
    article.dataset.qbHidden = '1';
    hidden.push(article);
  }

  return () => {
    for (const article of hidden) {
      article.style.display = '';
      delete article.dataset.qbHidden;
    }
    for (const placeholder of placeholders) placeholder.remove();
  };
}

let toastHost: HTMLElement | null = null;
let toastTimer = 0;

function toastRoot(): ShadowRoot {
  if (!toastHost || !toastHost.isConnected) {
    toastHost = document.createElement('div');
    toastHost.id = 'qb-toast-host';
    toastHost.style.cssText =
      'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;pointer-events:none;';
    document.documentElement.append(toastHost);
  }
  const root = toastHost.shadowRoot ?? toastHost.attachShadow({ mode: 'open' });
  if (!root.querySelector('.toast')) {
    const style = document.createElement('style');
    style.textContent = `
      .toast { pointer-events:auto; display:flex; align-items:center; gap:12px; min-width:260px; max-width:min(92vw,420px);
        padding:12px 14px; border-radius:12px; background:#0f1419; color:#e7e9ea;
        font:14px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; box-shadow:0 8px 30px rgba(0,0,0,.45); }
      .toast[hidden] { display:none; }
      .msg { flex:1; }
      .undo, .close { border:0; background:transparent; color:#1d9bf0; font:inherit; font-weight:600; cursor:pointer; padding:4px 6px; border-radius:8px; }
      .undo:hover, .close:hover { background:rgba(29,155,240,.12); }
      .close { color:#8b98a5; font-size:18px; line-height:1; padding:0 4px; }
      .toast.error .undo { display:none; }
      .toast.error { border:1px solid rgba(244,33,46,.5); }
      .toast.error .msg { color:#f7c1c5; }`;

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.hidden = true;

    const message = document.createElement('span');
    message.className = 'msg';

    const undo = document.createElement('button');
    undo.type = 'button';
    undo.className = 'undo';

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'close';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '×';
    close.addEventListener('click', hideToast);

    toast.append(message, undo, close);
    root.append(style, toast);
  }
  return root;
}

function showUndoToast(handle: string, id: string | null, restore: () => void): void {
  const root = toastRoot();
  const toast = root.querySelector<HTMLElement>('.toast')!;
  const msg = root.querySelector<HTMLElement>('.msg')!;
  const undo = root.querySelector<HTMLButtonElement>('.undo')!;

  toast.classList.remove('error');
  msg.textContent = t('blockedToast', [`@${handle}`]);
  undo.hidden = !id;
  undo.textContent = t('undo');
  undo.onclick = () => {
    if (!id) return;
    void (async () => {
      const result = await bridgeCall('unblock', { id }, 15_000).catch(() => null);
      if (result?.ok) {
        blockedIds.delete(id);
        restore();
        hideToast();
      } else {
        msg.textContent = t('undoFailed');
      }
    })();
  };

  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(hideToast, Math.max(2000, settings.toastMs));
}

function showErrorToast(error: unknown): void {
  const root = toastRoot();
  const toast = root.querySelector<HTMLElement>('.toast')!;
  const msg = root.querySelector<HTMLElement>('.msg')!;
  toast.classList.add('error');
  msg.textContent = errorMessage(error);
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(hideToast, 4000);
}

function hideToast(): void {
  const toast = toastHost?.shadowRoot?.querySelector<HTMLElement>('.toast');
  if (toast) toast.hidden = true;
}

function errorMessage(error: unknown): string {
  if (error instanceof BlockError) {
    if (error.status === 429) return t('errorRateLimit');
    if (error.status === 401 || error.status === 403) return t('errorAuth');
    if (error.status === 404) return t('errorNotFound');
    return error.detail || t('errorGeneric');
  }
  if (error instanceof Error && error.message === 'timeout') return t('errorTimeout');
  return t('errorGeneric');
}

async function refreshIds(): Promise<void> {
  const result = await bridgeCall('ids', {}, 10_000).catch(() => null);
  const ids = Array.isArray(result?.ids) ? (result!.ids as string[]).map(String) : [];
  if (ids.length) {
    blockedIds = new Set(ids);
    await setCachedBlockedIds(ids);
  }
}

async function blockById(id: string, handle: string, source: Source): Promise<Record<string, unknown>> {
  if (!id) return { ok: false, error: 'missing-id' };
  if (blockedIds.has(id)) return { ok: true, skipped: true };
  return queue.push(async () => {
    const wait = limiter.waitMs();
    if (wait > 0) await sleep(wait);
    const result = await bridgeCall('block', { id }, 15_000).catch(() => null);
    limiter.record();
    if (result?.ok) {
      blockedIds.add(id);
      await appendLog({ id, handle, at: Date.now(), source });
    }
    return result ?? { ok: false, error: 'network' };
  });
}

async function unblockById(id: string): Promise<Record<string, unknown>> {
  if (!id) return { ok: false, error: 'missing-id' };
  const result = await bridgeCall('unblock', { id }, 15_000).catch(() => null);
  if (result?.ok) blockedIds.delete(id);
  return result ?? { ok: false, error: 'network' };
}

function findArticle(handle: string): HTMLElement | null {
  const lower = handle.replace(/^@/, '').toLowerCase();
  for (const article of Array.from(document.querySelectorAll<HTMLElement>('article'))) {
    if (article.closest('article') !== article) continue;
    if ((getAuthor(article, location.href) ?? '').toLowerCase() !== lower) continue;
    if (!article.dataset.qbRef) article.dataset.qbRef = `r${(++refSeq).toString(36)}`;
    return article;
  }
  return null;
}

async function runImportIds(ids: string[], sendResponse: (response: unknown) => void): Promise<void> {
  let done = 0;
  let failed = 0;
  for (const id of ids) {
    const result = await blockById(id, '', 'import');
    if (result.ok) done += 1;
    else failed += 1;
    browser.runtime
      .sendMessage({ type: 'QB_PROGRESS', done, failed, total: ids.length })
      .catch(() => {});
    await sleep(settings.bulkDelayMs);
  }
  sendResponse({ ok: true, done, failed });
}

async function runExport(sendResponse: (response: unknown) => void): Promise<void> {
  const rows: BlockedRow[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;

  for (let page = 0; page < 20; page += 1) {
    const result = await bridgeCall('list', cursor ? { cursor } : {}, 20_000).catch(() => null);
    if (!result?.ok) {
      sendResponse({ ok: false, error: result?.error ?? 'export-failed', rows });
      return;
    }
    for (const user of (result.users as BlockedRow[]) ?? []) {
      if (seen.has(user.id)) continue;
      seen.add(user.id);
      rows.push(user);
    }
    browser.runtime.sendMessage({ type: 'QB_EXPORT_PROGRESS', count: rows.length }).catch(() => {});
    const next = result.next as string | null;
    if (!next) break;
    cursor = next;
    await sleep(300);
  }

  sendResponse({ ok: true, rows });
}

function collectAuthors(): string[] {
  const authors = new Map<string, string>();
  for (const article of Array.from(document.querySelectorAll<HTMLElement>('article'))) {
    if (article.closest('article') !== article) continue;
    if (article.dataset.qbHidden) continue;
    const handle = getAuthor(article, location.href);
    if (handle) authors.set(handle.toLowerCase(), handle);
  }
  return [...authors.values()];
}

/**
 * Injects "Block N authors in this thread" into an open post menu, right below
 * the native "Block @user" item, cloning its markup so styling stays native.
 */
function decorateOpenMenus(): void {
  if (!document.body || !hasAuth || !hasCsrf) return;
  if (!/^\/[^/]+\/status\/\d+/.test(location.pathname)) return;

  for (const menu of Array.from(document.querySelectorAll('[data-slot="xds-menu-content"]'))) {
    if (menu.querySelector('[data-qb-bulk-item]')) continue;

    const triggerId = menu.getAttribute('aria-labelledby');
    const trigger = triggerId ? document.getElementById(triggerId) : null;
    if (!trigger || !trigger.closest('article')) continue;

    const authors = collectAuthors();
    if (authors.length < 2) continue;

    const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const blockItem = items.find((item) => /^(block|bloquear)\b/i.test((item.textContent || '').trim()));
    const template = blockItem ?? items[items.length - 1];
    if (!template) continue;

    const item = template.cloneNode(true) as HTMLElement;
    item.removeAttribute('id');
    item.setAttribute('data-qb-bulk-item', '');
    item.setAttribute('tabindex', '0');

    const label = t('blockThread', [String(authors.length)]);
    const textNode = item.querySelector('div');
    if (textNode) textNode.textContent = label;
    else item.textContent = label;
    item.setAttribute('aria-label', label);

    const activate = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      window.setTimeout(() => openBulkPanel(authors), 50);
    };
    item.addEventListener('click', activate);
    item.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') activate(event);
    });

    if (blockItem) blockItem.after(item);
    else menu.append(item);
  }
}

function openBulkPanel(authors: string[]): void {
  const overlay = document.createElement('div');
  overlay.className = 'qb-overlay';
  const panel = document.createElement('div');
  panel.className = 'qb-panel';

  const title = document.createElement('h2');
  title.textContent = t('bulkTitle', [String(authors.length)]);
  const preview = document.createElement('p');
  preview.className = 'qb-preview';
  preview.textContent = authors.map((handle) => `@${handle}`).join('  ');

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'qb-secondary';
  cancel.textContent = t('cancel');
  cancel.addEventListener('click', () => overlay.remove());

  const confirm = document.createElement('button');
  confirm.type = 'button';
  confirm.className = 'qb-primary';
  confirm.textContent = t('bulkConfirm');
  confirm.addEventListener('click', () => {
    overlay.remove();
    void runBulk(authors);
  });

  const actions = document.createElement('div');
  actions.className = 'qb-actions';
  actions.append(cancel, confirm);
  panel.append(title, preview, actions);
  overlay.append(panel);
  document.documentElement.append(overlay);
}

async function runBulk(authors: string[]): Promise<void> {
  const panel = document.createElement('div');
  panel.className = 'qb-progress';
  const text = document.createElement('span');
  const stop = document.createElement('button');
  stop.type = 'button';
  stop.className = 'qb-secondary';
  stop.textContent = t('cancel');
  let cancelled = false;
  stop.addEventListener('click', () => {
    cancelled = true;
  });
  panel.append(text, stop);
  document.documentElement.append(panel);

  let done = 0;
  let failed = 0;
  for (const handle of authors) {
    if (cancelled) break;
    text.textContent = t('bulkProgress', [String(done + failed + 1), String(authors.length), handle]);
    const article = findArticle(handle);
    const id = await lookupId(handle, article?.dataset.qbRef ?? '');
    if (!id) {
      failed += 1;
    } else {
      const result = await blockById(id, handle, 'bulk');
      if (result.ok) {
        done += 1;
        hideAuthor(handle, article);
      } else {
        failed += 1;
      }
    }
    await sleep(settings.bulkDelayMs);
  }

  panel.remove();
  showBulkResult(done, failed);
  void refreshIds();
}

function showBulkResult(done: number, failed: number): void {
  const root = toastRoot();
  const toast = root.querySelector<HTMLElement>('.toast')!;
  const msg = root.querySelector<HTMLElement>('.msg')!;
  const undo = root.querySelector<HTMLButtonElement>('.undo')!;
  toast.classList.remove('error');
  undo.hidden = true;
  msg.textContent = t('bulkDone', [String(done), String(failed)]);
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(hideToast, 6000);
}
