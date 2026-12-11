import { BLOCK_CREATE, BLOCK_DESTROY, BLOCK_IDS, MSG } from '../lib/constants';
import { blockBody, blocksListUrl, readNextCursor } from '../lib/api';
import { extractCredentials, readHeaderSource, requestUrl, type HeaderMap } from '../lib/headers';
import { collectUsers } from '../lib/users';

interface BridgeState {
  authorization: string;
  csrf: string;
  authType: string;
  seenAt: number;
  lastAnnounce: number;
}

interface ApiResult {
  ok: boolean;
  status: number;
  error?: string;
  data?: unknown;
}

interface CallMessage {
  id: number;
  method: string;
  args?: Record<string, unknown>;
}

const state: BridgeState = {
  authorization: '',
  csrf: '',
  authType: '',
  seenAt: 0,
  lastAnnounce: 0,
};
const users = new Map<string, string>();
const inflight = new Map<string, Promise<ApiResult>>();

let idsCache: { at: number; ids: string[] } = { at: 0, ids: [] };
let lastIndexAt = 0;

function currentCsrf(): string {
  if (state.csrf) return state.csrf;
  const match = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : '';
}

function announce(): void {
  const now = Date.now();
  if (now - state.lastAnnounce < 1000) return;
  state.lastAnnounce = now;
  document.dispatchEvent(
    new CustomEvent(MSG.event, {
      detail: JSON.stringify({
        type: 'state',
        hasAuth: hasSession(),
        hasCsrf: Boolean(currentCsrf()),
        users: users.size,
      }),
    }),
  );
}

function hasSession(): boolean {
  if (!state.authorization) return false;
  if (/session/i.test(state.authType)) return true;
  if (/client|guest/i.test(state.authType)) return false;
  return Boolean(currentCsrf());
}

function capture(headers: HeaderMap): void {
  const { authorization, csrf } = extractCredentials(headers);
  let changed = false;
  if (authorization && authorization !== state.authorization) {
    state.authorization = authorization;
    changed = true;
  }
  if (csrf && csrf !== state.csrf) {
    state.csrf = csrf;
    changed = true;
  }
  const authType = headers['x-twitter-auth-type'];
  if (authType && authType !== state.authType) {
    state.authType = authType;
    changed = true;
  }
  if (changed) {
    state.seenAt = Date.now();
    announce();
  }
}

function addUser(handle: string, id: string): void {
  users.set(handle.toLowerCase(), id);
}

function indexPayload(text: string): void {
  if (!text || text.length < 40) return;
  if (!text.includes('screen_name') && !text.includes('rest_id')) return;
  const now = Date.now();
  if (now - lastIndexAt < 700) return;
  lastIndexAt = now;
  try {
    collectUsers(JSON.parse(text), addUser);
  } catch {
    /* not JSON */
  }
}

function installFetchHook(): void {
  const original = window.fetch;
  if (!original || (original as unknown as { __qb?: boolean }).__qb) return;

  const wrapped = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    try {
      const url = requestUrl(input);
      if (url.includes('api.x.com')) {
        const source = init?.headers ?? (input as Request)?.headers;
        capture(readHeaderSource(source));
      }
    } catch {
      /* ignore */
    }
    return original.apply(this as never, arguments as never);
  };
  (wrapped as unknown as { __qb?: boolean }).__qb = true;
  window.fetch = wrapped as typeof window.fetch;
}

function installXhrHook(): void {
  const proto = XMLHttpRequest.prototype;
  if ((proto.open as unknown as { __qb?: boolean }).__qb) return;

  const originalOpen = proto.open;
  const originalSend = proto.send;
  const originalSetHeader = proto.setRequestHeader;
  const meta = new WeakMap<XMLHttpRequest, { url: string; headers: HeaderMap }>();

  proto.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    try {
      meta.set(this, { url: String(url), headers: {} });
    } catch {
      /* ignore */
    }
    return originalOpen.apply(this, [method, url, ...rest] as never);
  } as typeof proto.open;

  proto.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
    const entry = meta.get(this);
    if (entry) entry.headers[name.toLowerCase()] = value;
    return originalSetHeader.call(this, name, value);
  } as typeof proto.setRequestHeader;

  proto.send = function (this: XMLHttpRequest, ...args: unknown[]) {
    const entry = meta.get(this);
    if (entry) {
      if (entry.url.includes('api.x.com')) capture(entry.headers);
      this.addEventListener('load', () => {
        try {
          if (this.responseType && this.responseType !== 'text') return;
          if (!/flow\/timeline|blocks|graphql|users|search/i.test(entry.url)) return;
          indexPayload(this.responseText);
        } catch {
          /* ignore */
        }
      });
    }
    return originalSend.apply(this, args as never);
  } as typeof proto.send;

  (proto.open as unknown as { __qb?: boolean }).__qb = true;
}

function searchProps(value: unknown, target: string, depth: number, seen: Set<object>): string | null {
  if (!value || typeof value !== 'object' || depth > 10) return null;
  if (seen.has(value as object)) return null;
  seen.add(value as object);

  if (Array.isArray(value)) {
    for (const item of value.slice(0, 40)) {
      const found = searchProps(item, target, depth + 1, seen);
      if (found) return found;
    }
    return null;
  }

  const record = value as Record<string, unknown>;
  const legacy = record.legacy as Record<string, unknown> | undefined;
  const core = record.core as Record<string, unknown> | undefined;
  const screen =
    typeof record.screen_name === 'string'
      ? record.screen_name
      : typeof legacy?.screen_name === 'string'
        ? legacy.screen_name
        : typeof core?.screen_name === 'string'
          ? core.screen_name
          : null;

  if (screen && screen.toLowerCase() === target) {
    const id = record.rest_id ?? record.id_str ?? record.id ?? legacy?.id_str;
    if (id !== undefined && id !== null && /^\d+$/.test(String(id))) return String(id);
  }

  let visited = 0;
  for (const key of Object.keys(record)) {
    if (['return', 'child', 'sibling', 'stateNode', 'alternate', '_owner'].includes(key)) continue;
    if (visited++ > 80) break;
    const found = searchProps(record[key], target, depth + 1, seen);
    if (found) return found;
  }
  return null;
}

function findUserIdInElement(root: Element, handle: string): string | null {
  const target = handle.toLowerCase();
  const nodes: Element[] = [root, ...Array.from(root.querySelectorAll('*'))];
  for (const node of nodes) {
    for (const key of Object.keys(node)) {
      if (!key.startsWith('__react')) continue;
      const fiber = (node as unknown as Record<string, { memoizedProps?: unknown; pendingProps?: unknown }>)[key];
      const props = fiber?.memoizedProps ?? fiber?.pendingProps;
      const found = searchProps(props, target, 0, new Set());
      if (found) return found;
    }
  }
  return null;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function apiPost(url: string, body: string): Promise<ApiResult> {
  if (!state.authorization) return { ok: false, status: 0, error: 'no-auth' };
  const csrf = currentCsrf();
  if (!csrf) return { ok: false, status: 0, error: 'no-csrf' };

  try {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        authorization: state.authorization,
        'x-csrf-token': csrf,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    const text = await response.text().catch(() => '');
    if (!response.ok) {
      let error = `status-${response.status}`;
      const parsed = safeJson(text) as { errors?: Array<{ message?: string }> } | null;
      if (parsed?.errors?.[0]?.message) error = parsed.errors[0].message;
      return { ok: false, status: response.status, error };
    }
    return { ok: true, status: response.status, data: safeJson(text) };
  } catch {
    return { ok: false, status: 0, error: 'network' };
  }
}

async function apiGet(url: string): Promise<ApiResult> {
  if (!state.authorization) return { ok: false, status: 0, error: 'no-auth' };
  const csrf = currentCsrf();
  try {
    const response = await fetch(url, {
      credentials: 'include',
      headers: {
        authorization: state.authorization,
        ...(csrf ? { 'x-csrf-token': csrf } : {}),
      },
    });
    const text = await response.text().catch(() => '');
    if (!response.ok) return { ok: false, status: response.status, error: `status-${response.status}` };
    return { ok: true, status: response.status, data: safeJson(text) };
  } catch {
    return { ok: false, status: 0, error: 'network' };
  }
}

function dedupe(key: string, task: () => Promise<ApiResult>): Promise<ApiResult> {
  const existing = inflight.get(key);
  if (existing) return existing;
  const run = task().finally(() => inflight.delete(key));
  inflight.set(key, run);
  return run;
}

/** Resolves a handle to a numeric id through X's typeahead endpoint. */
async function resolveHandleRemote(handle: string): Promise<{
  ok: boolean;
  userId: string | null;
  error?: string;
}> {
  const normalized = handle.replace(/^@/, '').trim();
  if (!normalized) return { ok: false, userId: null, error: 'missing-handle' };

  const cached = users.get(normalized.toLowerCase());
  if (cached) return { ok: true, userId: cached };

  const url = `https://api.x.com/1.1/search/typeahead.json?q=${encodeURIComponent(
    normalized,
  )}&src=search_box&result_type=users`;
  const result = await apiGet(url);
  if (!result.ok) return { ok: false, userId: null, error: result.error };

  const payload = result.data as { users?: Array<Record<string, unknown>> } | null;
  const list = Array.isArray(payload?.users) ? payload.users : [];
  const exact = list.find(
    (user) => String(user.screen_name ?? '').toLowerCase() === normalized.toLowerCase(),
  );
  const id = exact ? String(exact.id_str ?? exact.id ?? '') : '';
  if (id && /^\d+$/.test(id)) {
    users.set(normalized.toLowerCase(), id);
    return { ok: true, userId: id };
  }
  return { ok: true, userId: null };
}

async function blockUser(id: string): Promise<ApiResult> {
  return dedupe(`block:${id}`, async () => {
    const result = await apiPost(BLOCK_CREATE, blockBody(id));
    if (result.ok) idsCache = { at: 0, ids: [] };
    return result;
  });
}

async function unblockUser(id: string): Promise<ApiResult> {
  return dedupe(`unblock:${id}`, async () => {
    const result = await apiPost(BLOCK_DESTROY, blockBody(id));
    if (result.ok) idsCache = { at: 0, ids: [] };
    return result;
  });
}

async function getBlockedIds(): Promise<{ ok: boolean; ids: string[]; error?: string }> {
  if (Date.now() - idsCache.at < 60_000 && idsCache.ids.length) {
    return { ok: true, ids: idsCache.ids };
  }
  const result = await apiGet(`${BLOCK_IDS}?stringify_ids=true&count=5000`);
  const data = result.data as { ids?: unknown } | null;
  const ids = Array.isArray(data?.ids) ? data!.ids.map(String) : [];
  if (result.ok) idsCache = { at: Date.now(), ids };
  return { ok: result.ok, ids, error: result.error };
}

function waitFor<T>(getter: () => T | null, timeoutMs: number): Promise<T | null> {
  return new Promise((resolve) => {
    const start = Date.now();
    const tick = () => {
      const value = getter();
      if (value) return resolve(value);
      if (Date.now() - start > timeoutMs) return resolve(null);
      setTimeout(tick, 50);
    };
    tick();
  });
}

function hideTemporarily(element: Element): void {
  const html = element as HTMLElement;
  const previous = html.style.visibility;
  html.style.visibility = 'hidden';
  setTimeout(() => {
    html.style.visibility = previous;
  }, 1200);
}

async function uiBlock(handle: string, ref?: string): Promise<ApiResult> {
  const root = ref ? document.querySelector(`[data-qb-ref="${CSS.escape(ref)}"]`) : null;
  const article =
    root ??
    Array.from(document.querySelectorAll('article')).find((element) =>
      Array.from(element.querySelectorAll('a[href*="/status/"]')).some((link) => {
        const path = new URL((link as HTMLAnchorElement).href, location.href).pathname;
        return path.toLowerCase().startsWith(`/${handle.toLowerCase()}/`);
      }),
    );

  if (!article) return { ok: false, status: 0, error: 'article-not-found' };

  const guard = document.createElement('style');
  guard.textContent =
    '[data-slot="xds-menu-content"],[data-slot="xds-modal-surface"],[data-slot="xds-modal-viewport"]{visibility:hidden!important}';
  document.documentElement.append(guard);

  try {
    const more = article.querySelector(
      'button[aria-haspopup="menu"][data-slot="xds-menu-trigger"], button[aria-label="More"], button[aria-label="Mais"]',
    ) as HTMLElement | null;
    if (!more) return { ok: false, status: 0, error: 'more-not-found' };

    more.click();
    const menu = await waitFor(
      () => document.querySelector('[data-slot="xds-menu-content"]'),
      2000,
    );
    if (!menu) return { ok: false, status: 0, error: 'menu-not-found' };

    const item = Array.from(menu.querySelectorAll('[role="menuitem"]')).find((element) =>
      /^(block|bloquear)\s/i.test((element.textContent || '').trim()),
    ) as HTMLElement | undefined;
    if (!item) {
      (document.activeElement as HTMLElement | null)?.blur();
      return { ok: false, status: 0, error: 'block-item-not-found' };
    }

    hideTemporarily(menu);
    item.click();

    const surface = await waitFor(
      () => document.querySelector('[data-slot="xds-modal-surface"][role="dialog"]'),
      2000,
    );
    if (!surface) return { ok: false, status: 0, error: 'modal-not-found' };

    const confirm = Array.from(surface.querySelectorAll('button')).find((element) =>
      /^(block|bloquear)$/i.test((element.textContent || '').trim()),
    ) as HTMLElement | undefined;
    if (!confirm) return { ok: false, status: 0, error: 'confirm-not-found' };

    hideTemporarily(surface);
    confirm.click();
    await waitFor(
      () => (document.querySelector('[data-slot="xds-modal-surface"]') ? null : true),
      4000,
    );
    return { ok: true, status: 200 };
  } finally {
    window.setTimeout(() => guard.remove(), 600);
  }
}

async function listBlocked(cursor?: string): Promise<{
  ok: boolean;
  users: Array<{ screen_name: string; id: string; name?: string }>;
  next: string | null;
  error?: string;
}> {
  const result = await apiGet(blocksListUrl(cursor));
  if (!result.ok) return { ok: false, users: [], next: null, error: result.error };
  const payload = result.data as { users?: unknown } | null;
  const rawUsers = Array.isArray(payload?.users) ? payload!.users : [];
  const rows = rawUsers
    .map((user) => {
      const record = user as Record<string, unknown>;
      const screen = String(record.screen_name ?? '');
      const id = String(record.id_str ?? record.id ?? '');
      return { screen_name: screen, id, name: typeof record.name === 'string' ? record.name : undefined };
    })
    .filter((row) => row.screen_name && /^\d+$/.test(row.id));
  return { ok: true, users: rows, next: readNextCursor(payload) };
}

function handleCall(message: CallMessage): void {
  const { id, method } = message;
  const args = (message.args ?? {}) as Record<string, unknown>;

  const reply = (data: unknown) => {
    document.dispatchEvent(
      new CustomEvent(MSG.reply, { detail: JSON.stringify({ id, ...(data as object) }) }),
    );
  };

  switch (method) {
    case 'status': {
      reply({
        ok: true,
        hasAuth: hasSession(),
        hasCsrf: Boolean(currentCsrf()),
        authType: state.authType,
        users: users.size,
      });
      return;
    }
    case 'lookup': {
      const handle = String(args.handle ?? '');
      reply({ ok: true, userId: users.get(handle.toLowerCase()) ?? null });
      return;
    }
    case 'resolve': {
      const handle = String(args.handle ?? '');
      const ref = typeof args.ref === 'string' ? args.ref : '';
      const cached = users.get(handle.toLowerCase()) ?? null;
      if (cached) {
        reply({ ok: true, userId: cached });
        return;
      }
      const element = ref ? document.querySelector(`[data-qb-ref="${CSS.escape(ref)}"]`) : null;
      const found = element ? findUserIdInElement(element, handle) : null;
      if (found) users.set(handle.toLowerCase(), found);
      reply({ ok: true, userId: found });
      return;
    }
    case 'resolveRemote': {
      void resolveHandleRemote(String(args.handle ?? '')).then((result) => reply(result));
      return;
    }
    case 'block': {
      void blockUser(String(args.id ?? '')).then((result) => reply(result));
      return;
    }
    case 'unblock': {
      void unblockUser(String(args.id ?? '')).then((result) => reply(result));
      return;
    }
    case 'uiBlock': {
      void uiBlock(String(args.handle ?? ''), typeof args.ref === 'string' ? args.ref : undefined).then(
        (result) => reply(result),
      );
      return;
    }
    case 'ids': {
      void getBlockedIds().then((result) => reply(result));
      return;
    }
    case 'list': {
      void listBlocked(typeof args.cursor === 'string' ? args.cursor : undefined).then((result) =>
        reply(result),
      );
      return;
    }
    default:
      reply({ ok: false, error: 'unknown-method' });
  }
}

export default defineContentScript({
  matches: ['*://x.com/*', '*://twitter.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    installFetchHook();
    installXhrHook();

    document.addEventListener(MSG.call, (event) => {
      const raw = (event as CustomEvent<string>).detail;
      if (typeof raw !== 'string') return;
      let message: CallMessage;
      try {
        message = JSON.parse(raw) as CallMessage;
      } catch {
        return;
      }
      if (message && typeof message.id === 'number' && typeof message.method === 'string') {
        handleCall(message);
      }
    });

    document.addEventListener('DOMContentLoaded', announce, { once: true });
    setTimeout(announce, 1500);
    announce();
  },
});
