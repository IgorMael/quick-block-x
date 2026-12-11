import { describe, expect, it } from 'vitest';
import { parseImportCsv, toCsv } from '../src/lib/csv';

describe('csv', () => {
  it('parses a header CSV with ids and handles', () => {
    const parsed = parseImportCsv(
      'screen_name,id,name\n@IDF,18576537,"Israel, Defense"\nhttps://x.com/user,,\n',
    );
    expect(parsed.ids).toEqual(['18576537']);
    expect(parsed.handles).toEqual(['IDF', 'user']);
  });

  it('parses a plain list without headers', () => {
    const parsed = parseImportCsv('@alice\n12345678\nbob\n');
    expect(parsed.handles).toEqual(['alice', 'bob']);
    expect(parsed.ids).toEqual(['12345678']);
  });

  it('ignores empty files and unknown cells', () => {
    expect(parseImportCsv('')).toEqual({ ids: [], handles: [] });
    expect(parseImportCsv('hello world\nnot a handle!!')).toEqual({ ids: [], handles: [] });
  });

  it('round-trips through toCsv with escaping', () => {
    const text = toCsv([
      { screen_name: 'IDF', id: '18576537', name: 'Israel, Defense "Forces"' },
      { screen_name: 'user', id: '1' },
    ]);
    expect(text.split('\n')[0]).toBe('screen_name,id,name');
    const parsed = parseImportCsv(text);
    expect(parsed.ids).toEqual(['18576537', '1']);
    expect(parsed.handles).toEqual(['IDF', 'user']);
  });
});
