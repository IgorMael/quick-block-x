import { handleFromHref, tweetAuthorFromHref } from './handles';

/** Action bar group of an article, anchored on the like button (locale independent). */
export function getActionGroup(article: Element): Element | null {
  const like = article.querySelector('[data-engagement-action="like"]');
  if (!like || like.closest('article') !== article) return null;
  let node: Element | null = like;
  while (node && node !== article) {
    if (node.getAttribute('role') === 'group') return node;
    node = node.parentElement;
  }
  return null;
}

/**
 * Author of an article. Uses the status link first (unique per tweet) and falls
 * back to the first profile link, ignoring links from quoted (nested) articles.
 */
export function getAuthor(article: Element, baseUrl: string): string | null {
  for (const link of Array.from(article.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
    if (link.closest('article') !== article) continue;
    const author = tweetAuthorFromHref(link.href || link.getAttribute('href') || '', baseUrl);
    if (author) return author;
  }
  for (const link of Array.from(article.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
    if (link.closest('article') !== article) continue;
    const handle = handleFromHref(link.href || link.getAttribute('href') || '', baseUrl);
    if (handle) return handle;
  }
  return null;
}

export function getSlot(article: Element): Element | null {
  const slot = article.querySelector('[data-qb-slot]');
  return slot && slot.closest('article') === article ? slot : null;
}
