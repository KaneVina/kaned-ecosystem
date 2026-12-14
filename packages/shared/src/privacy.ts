/**
 * Display-only masking of personal data. Never use the result to look anything up:
 * the real value stays on the account.
 */

/**
 * Hides most of an e-mail's local part and keeps the domain:
 * `wtskane@gmail.com` → `wts***ne@gmail.com` (first 3 + *** + last 2).
 * A local part shorter than 6 characters keeps proportionally fewer characters, so it is never shown whole:
 * 5 → `a***e`, 4 → `a***d`, 3 or 2 → `a***`, 1 → `***`.
 */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return '';
  const at = email.lastIndexOf('@');
  const local = at > 0 ? email.slice(0, at) : email;
  const domain = at > 0 ? email.slice(at) : '';
  const n = local.length;
  let head: number;
  let tail: number;
  if (n >= 6) {
    head = 3;
    tail = 2;
  } else if (n >= 4) {
    head = 1;
    tail = 1;
  } else if (n >= 2) {
    head = 1;
    tail = 0;
  } else {
    head = 0;
    tail = 0;
  }
  return `${local.slice(0, head)}***${tail ? local.slice(n - tail) : ''}${domain}`;
}
