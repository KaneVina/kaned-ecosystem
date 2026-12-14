import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { safeImageSrc, safeLinkHref, UNTRUSTED_LINK_REL } from '@kaned/shared';

/**
 * HTML from untrusted text (a repository README, say) made safe to put into the page: DOMPurify drops scripts,
 * event handlers (<img onerror>), forms and frames; links and images keep only safe addresses, and every link
 * opens in a new tab with rel="noopener noreferrer".
 */
const purify = DOMPurify();
purify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    const href = safeLinkHref(node.getAttribute('href'));
    if (href === null) node.removeAttribute('href');
    else if (!href.startsWith('#')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', UNTRUSTED_LINK_REL);
    }
  }
  if (node.tagName === 'IMG') {
    const src = safeImageSrc(node.getAttribute('src'));
    if (src === null) node.removeAttribute('src');
    node.setAttribute('loading', 'lazy');
    node.setAttribute('referrerpolicy', 'no-referrer');
  }
});

export function sanitizeHtml(html: string): string {
  return purify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'base', 'meta', 'link'],
    FORBID_ATTR: ['style'],
    ADD_ATTR: ['target'],
  });
}

/** Markdown from an untrusted source as safe HTML. */
export function markdownToSafeHtml(md: string): string {
  return sanitizeHtml(marked.parse(md, { async: false }) as string);
}
