/** Pixels from the bottom that still count as "read to the end" (step 2 of onboarding). */
export const READ_END_TOLERANCE = 8;

/**
 * Whether the privacy notes have been scrolled to the end, so the checkbox may unlock.
 * Content that does not scroll at all counts as read at once.
 */
export function readToEnd(box: { scrollTop: number; clientHeight: number; scrollHeight: number }, tolerance = READ_END_TOLERANCE): boolean {
  if (box.scrollHeight <= box.clientHeight + tolerance) return true;
  return box.scrollTop + box.clientHeight >= box.scrollHeight - tolerance;
}

/** Share of the notes scrolled through, 0–1, for the read-progress bar. */
export function readProgress(box: { scrollTop: number; clientHeight: number; scrollHeight: number }): number {
  const room = box.scrollHeight - box.clientHeight;
  if (room <= 0) return 1;
  return Math.min(1, Math.max(0, box.scrollTop / room));
}
