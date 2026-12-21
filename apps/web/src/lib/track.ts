import type { ClientEventInput, TrackedTool } from '@kaned/shared';
import { getAccessToken, http } from '@/lib/api';

/**
 * Activity the browser reports itself (signed-in people only), for the admin's activity log: tools that work in
 * the browser and what was typed into search boxes. Fire and forget: a failure never bothers the person.
 */
export function logEvent(type: ClientEventInput['type'], data: ClientEventInput['data']) {
  if (!getAccessToken()) return;
  void http.post('/activity/event', { type, data }).catch(() => undefined);
}

export const logTool = (tool: TrackedTool, action: string, data: ClientEventInput['data'] = {}) => logEvent('tool', { tool, action, ...data });

/** Names and sizes of files, never their contents. */
export const filesInfo = (files: Array<{ name: string; size?: number }>) => ({
  files: files.slice(0, 30).map((f) => f.name.slice(0, 120)),
  bytes: files.reduce((a, f) => a + (f.size ?? 0), 0),
});
