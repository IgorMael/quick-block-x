export const API_ORIGIN = 'https://api.x.com';

export const BLOCK_CREATE = `${API_ORIGIN}/1.1/blocks/create.json`;
export const BLOCK_DESTROY = `${API_ORIGIN}/1.1/blocks/destroy.json`;
export const BLOCK_LIST = `${API_ORIGIN}/1.1/blocks/list.json`;
export const BLOCK_IDS = `${API_ORIGIN}/1.1/blocks/ids.json`;

export const LIMITS = {
  blockPerWindow: 400,
  unblockPerWindow: 187,
  windowMs: 15 * 60 * 1000,
};

export const DEFAULTS = {
  hideBlockedTweets: true,
  toastMs: 6000,
  bulkDelayMs: 3000,
  bulkMax: 500,
};

export const STORAGE = {
  settings: 'qb:settings',
  log: 'qb:log',
  blockedIds: 'qb:blockedIds',
};

export const MSG = {
  call: 'qb:call',
  reply: 'qb:reply',
  event: 'qb:event',
} as const;
