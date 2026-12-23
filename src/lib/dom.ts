import { handleFromHref, tweetAuthorFromHref } from './handles';

/**
 * Action bar of an article, anchored on the like button (locale independent).
 * X omits `role="group"` from bars with no counts to announce (0 replies, 0
 * likes), so look for the nearest ancestor holding the sibling controls and
 * only fall back to `role="group"`.
 */
export function getActionGroup(article: Element): Element | null {
  const like = article.querySelector('[data-engagement-action="like"]');
  if (!like || like.closest('article') !== article) return null;
  let roleGroup: Element | null = null;
  let node: Element | null = like.parentElement;
  while (node && node !== article) {
    if (!roleGroup && node.getAttribute('role') === 'group') roleGroup = node;
    const actions = Array.from(node.querySelectorAll('[data-engagement-action]')).filter(
      (action) => action.closest('article') === article,
    );
    if (actions.length > 1) return node;
    node = node.parentElement;
  }
  return roleGroup;
}

/**
 * Author of an article, ignoring links from quoted (nested) articles. A quoted
 * post also ships an overlay status link to the quoted author that can precede
 * the article's own status link, so prefer the status link matching the
 * header's profile link before falling back to the first status link.
 */
export function getAuthor(article: Element, baseUrl: string): string | null {
  const hrefs: string[] = [];
  for (const link of Array.from(article.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
    if (link.closest('article') !== article) continue;
    hrefs.push(link.href || link.getAttribute('href') || '');
  }

  const statusAuthors: string[] = [];
  let profileHandle: string | null = null;
  for (const href of hrefs) {
    const statusAuthor = tweetAuthorFromHref(href, baseUrl);
    if (statusAuthor) {
      statusAuthors.push(statusAuthor);
      continue;
    }
    if (!profileHandle) profileHandle = handleFromHref(href, baseUrl);
  }

  const ownStatus = profileHandle
    ? statusAuthors.find((author) => author.toLowerCase() === profileHandle!.toLowerCase())
    : undefined;
  return ownStatus ?? statusAuthors[0] ?? profileHandle;
}

export function getSlot(article: Element): Element | null {
  const slot = article.querySelector('[data-qb-slot]');
  return slot && slot.closest('article') === article ? slot : null;
}
