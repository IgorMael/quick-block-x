import { describe, expect, it } from 'vitest';
import {
  handleFromHref,
  handleFromPath,
  normalizeHandle,
  tweetAuthorFromHref,
} from '../src/lib/handles';

describe('handles', () => {
  it('normalizes handles from user input', () => {
    expect(normalizeHandle(' IDF ')).toBe('IDF');
    expect(normalizeHandle('@user_1')).toBe('user_1');
    expect(normalizeHandle('bad handle')).toBeNull();
    expect(normalizeHandle('a'.repeat(16))).toBeNull();
  });

  it('parses profile paths and rejects reserved routes', () => {
    expect(handleFromPath('/IDF')).toBe('IDF');
    expect(handleFromPath('/IDF/with_replies')).toBe('IDF');
    expect(handleFromPath('/settings')).toBeNull();
    expect(handleFromPath('/i/loop')).toBeNull();
    expect(handleFromPath('/')).toBeNull();
  });

  it('resolves handles from hrefs', () => {
    expect(handleFromHref('/user', 'https://x.com')).toBe('user');
    expect(handleFromHref('https://twitter.com/user', 'https://x.com')).toBe('user');
    expect(handleFromHref('not a url', 'x')).toBeNull();
  });

  it('extracts authors from status links', () => {
    expect(tweetAuthorFromHref('/IDF/status/2121242780299087904', 'https://x.com')).toBe('IDF');
    expect(tweetAuthorFromHref('/IDF/photo/1', 'https://x.com')).toBeNull();
    expect(tweetAuthorFromHref('/settings/status/1', 'https://x.com')).toBeNull();
  });
});
