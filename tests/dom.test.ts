// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { getActionGroup, getAuthor, getSlot } from '../src/lib/dom';

const ARTICLE = `
<article id="outer">
  <div class="flex gap-2">
    <div><a href="/IDF"><img alt="IDF" /></a></div>
    <div class="flex min-w-0 flex-1 flex-col">
      <div class="flex items-start justify-between gap-2">
        <div>
          <a href="/IDF">Israel Defense Forces</a>
          <a href="/IDF">@IDF</a>
        </div>
        <div><button aria-label="More" data-slot="xds-menu-trigger" aria-haspopup="menu"></button></div>
      </div>
      <div>Body text <a href="/IDF/status/2121242780299087904">Nov 13</a></div>
      <div role="group" aria-label="1 reply, 2 likes">
        <div data-engagement-action="reply"><button>Reply</button></div>
        <div data-engagement-action="like"><button>Like</button></div>
        <div data-engagement-action="share"><button>Share</button></div>
      </div>
      <article id="inner">
        <a href="/quoted">Quoted</a>
        <a href="/quoted/status/2">Nov 13</a>
        <div role="group"><div data-engagement-action="like"><button>Like</button></div></div>
      </article>
    </div>
  </div>
</article>
`;

const BASE = 'https://x.com';

describe('dom helpers', () => {
  beforeEach(() => {
    document.body.innerHTML = ARTICLE;
  });

  it('finds the action bar group from the like button', () => {
    const group = getActionGroup(document.querySelector('article')!);
    expect(group?.getAttribute('role')).toBe('group');
    expect(group?.getAttribute('aria-label')).toContain('likes');
  });

  it('finds the action bar when X omits role="group" (zero-count bars)', () => {
    document.body.innerHTML = ARTICLE.replace('role="group" aria-label="1 reply, 2 likes"', '');
    const outer = document.querySelector('article')!;
    const group = getActionGroup(outer);
    expect(group).not.toBeNull();
    expect(group).toBe(outer.querySelector('[data-engagement-action="like"]')!.parentElement);
    expect(group?.querySelector('[data-engagement-action="share"]')).not.toBeNull();
  });

  it('returns the article author from the status link', () => {
    expect(getAuthor(document.querySelector('article')!, BASE)).toBe('IDF');
  });

  it('does not pick the quoted author from a nested article', () => {
    expect(getAuthor(document.querySelector('article')!, BASE)).toBe('IDF');
    expect(getAuthor(document.querySelector('#inner')!, BASE)).toBe('quoted');
  });

  it('falls back to profile links when there is no status link', () => {
    document.body.innerHTML = ARTICLE.replace(/<a href="\/IDF\/status[^>]*>Nov 13<\/a>/, '');
    expect(getAuthor(document.querySelector('article')!, BASE)).toBe('IDF');
  });

  it('ignores the quoted post overlay link that precedes the own status link', () => {
    document.body.innerHTML = ARTICLE.replace(
      /<a href="\/IDF\/status[^>]*>Nov 13<\/a>/,
      '<a href="/quoted/status/2"></a><a href="/IDF/status/1">Nov 13</a>',
    );
    expect(getAuthor(document.querySelector('article')!, BASE)).toBe('IDF');
  });

  it('detects injected slots only on their own article', () => {
    const outer = document.querySelector('article')!;
    const inner = document.querySelector('#inner')!;
    expect(getSlot(outer)).toBeNull();

    const slot = document.createElement('div');
    slot.dataset.qbSlot = '';
    inner.appendChild(slot);
    expect(getSlot(outer)).toBeNull();
    expect(getSlot(inner)).toBe(slot);
  });
});
