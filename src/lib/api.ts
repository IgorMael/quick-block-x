import { BLOCK_LIST } from './constants';

export function blockBody(userId: string): string {
  return `user_id=${encodeURIComponent(userId)}`;
}

export function blocksListUrl(cursor?: string): string {
  const params = new URLSearchParams({
    count: '5000',
    skip_status: '1',
    include_user_entities: 'false',
  });
  if (cursor) params.set('cursor', cursor);
  return `${BLOCK_LIST}?${params.toString()}`;
}

export function readNextCursor(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const cursor = record.next_cursor_str ?? record.next_cursor;
  if (cursor === undefined || cursor === null) return null;
  const value = String(cursor);
  return value === '0' || value === '' ? null : value;
}
