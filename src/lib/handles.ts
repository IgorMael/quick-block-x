export const HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;

const RESERVED = new Set([
  'home',
  'explore',
  'notifications',
  'messages',
  'i',
  'settings',
  'search',
  'compose',
  'login',
  'logout',
  'signup',
  'tos',
  'privacy',
  'jobs',
  'help',
  'about',
  'download',
  'account',
  'premium',
  'verified',
  'lists',
  'bookmarks',
  'communities',
  'grok',
]);

export function normalizeHandle(raw: string): string | null {
  const handle = raw.trim().replace(/^@/, '');
  return HANDLE_RE.test(handle) ? handle : null;
}

export function handleFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/([A-Za-z0-9_]{1,15})(?:\/|$)/);
  const handle = match?.[1];
  if (!handle) return null;
  return RESERVED.has(handle.toLowerCase()) ? null : handle;
}

export function handleFromHref(href: string, base: string): string | null {
  try {
    return handleFromPath(new URL(href, base).pathname);
  } catch {
    return null;
  }
}

export function tweetAuthorFromHref(href: string, base: string): string | null {
  try {
    const match = new URL(href, base).pathname.match(/^\/([A-Za-z0-9_]{1,15})\/status\/\d+/);
    const handle = match?.[1];
    if (!handle) return null;
    return RESERVED.has(handle.toLowerCase()) ? null : handle;
  } catch {
    return null;
  }
}
