import { describe, expect, it } from 'vitest';
import { collectUsers } from '../src/lib/users';

describe('collectUsers', () => {
  it('indexes flat user objects', () => {
    const users = new Map<string, string>();
    const count = collectUsers(
      { users: [{ screen_name: 'IDF', id_str: '18576537', name: 'Israel Defense Forces' }] },
      (handle, id) => users.set(handle, id),
    );
    expect(count).toBe(1);
    expect(users.get('IDF')).toBe('18576537');
  });

  it('indexes GraphQL legacy shapes and numeric ids', () => {
    const users = new Map<string, string>();
    collectUsers(
      {
        data: {
          user: {
            result: { rest_id: '42', legacy: { screen_name: 'someone' } },
          },
        },
      },
      (handle, id) => users.set(handle, id),
    );
    expect(users.get('someone')).toBe('42');

    collectUsers({ user: { screen_name: 'numeric', id: 99 } }, (handle, id) => users.set(handle, id));
    expect(users.get('numeric')).toBe('99');
  });

  it('indexes the new web client shape (rest_id + core.screen_name)', () => {
    const users = new Map<string, string>();
    collectUsers(
      { props: { user: { rest_id: '18576537', core: { screen_name: 'IDF' } } } },
      (handle, id) => users.set(handle, id),
    );
    expect(users.get('IDF')).toBe('18576537');
  });

  it('ignores objects without a valid handle', () => {
    const users = new Map<string, string>();
    const count = collectUsers(
      { items: [{ screen_name: 'bad handle', id_str: '1' }, { id_str: '2' }, { text: 'hi' }] },
      (handle, id) => users.set(handle, id),
    );
    expect(count).toBe(0);
    expect(users.size).toBe(0);
  });
});
