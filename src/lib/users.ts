import { HANDLE_RE } from './handles';

export type UserIndexer = (handle: string, id: string) => void;

const MAX_NODES = 200_000;

/**
 * Walks any JSON payload and indexes user objects as screen_name -> numeric id.
 * Supports flat ({ screen_name, id_str }), rest ({ rest_id, screen_name }) and
 * GraphQL ({ rest_id, legacy: { screen_name } }) shapes.
 */
export function collectUsers(payload: unknown, add: UserIndexer, limit = 5000): number {
  let found = 0;
  let visited = 0;
  const seen = new WeakSet<object>();
  const stack: unknown[] = [payload];

  while (stack.length && found < limit && visited < MAX_NODES) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    if (seen.has(node)) continue;
    seen.add(node);
    visited += 1;

    if (Array.isArray(node)) {
      for (const item of node) stack.push(item);
      continue;
    }

    const record = node as Record<string, unknown>;
    const legacy = record.legacy as Record<string, unknown> | undefined;
    const core = record.core as Record<string, unknown> | undefined;
    const screenName =
      typeof record.screen_name === 'string'
        ? record.screen_name
        : typeof legacy?.screen_name === 'string'
          ? legacy.screen_name
          : typeof core?.screen_name === 'string'
            ? core.screen_name
            : null;

    const rawId =
      record.rest_id ??
      record.id_str ??
      (record.id !== undefined && record.id !== null ? record.id : undefined) ??
      legacy?.id_str;

    if (screenName && rawId !== undefined && rawId !== null) {
      const id = String(rawId);
      if (HANDLE_RE.test(screenName) && /^\d+$/.test(id)) {
        add(screenName, id);
        found += 1;
      }
    }

    for (const value of Object.values(record)) {
      if (value && typeof value === 'object') stack.push(value);
    }
  }

  return found;
}
