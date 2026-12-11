import { describe, expect, it } from 'vitest';
import { extractCredentials, readHeaderSource, requestUrl } from '../src/lib/headers';

describe('headers', () => {
  it('reads a Headers instance', () => {
    const headers = new Headers();
    headers.set('Authorization', 'Bearer abc');
    headers.set('X-CSRF-Token', 'tok');

    const map = readHeaderSource(headers);
    expect(map).toEqual({ authorization: 'Bearer abc', 'x-csrf-token': 'tok' });
    expect(extractCredentials(map)).toEqual({ authorization: 'Bearer abc', csrf: 'tok' });
  });

  it('reads tuple arrays and plain objects', () => {
    expect(readHeaderSource([['Authorization', 'Bearer a']])).toEqual({ authorization: 'Bearer a' });
    expect(readHeaderSource({ 'X-CSRF-Token': 't' })).toEqual({ 'x-csrf-token': 't' });
  });

  it('reads headers from a Request and resolves its url', () => {
    const request = new Request('https://api.x.com/1.1/flow/timeline.json', {
      headers: { authorization: 'Bearer z' },
    });
    expect(requestUrl(request)).toContain('api.x.com');
    expect(readHeaderSource(request.headers).authorization).toBe('Bearer z');
  });

  it('returns empty maps for missing sources', () => {
    expect(readHeaderSource(undefined)).toEqual({});
    expect(requestUrl(42)).toBe('');
  });
});
