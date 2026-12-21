import type { Request, RequestHandler } from 'express';
import type { TrackedTool } from '@kaned/shared';
import { trackEvent } from './track.js';

/**
 * Logs a tool's use for the admin's activity log once the request has succeeded: a 'tool' event with the tool,
 * an action and what `describe` picks from the request and the JSON answer. Reads only; never changes the answer.
 */
export function toolLog(tool: TrackedTool, describe: (req: Request, body: Record<string, unknown> | null) => Record<string, unknown> | null): RequestHandler {
  return (req, res, next) => {
    let body: Record<string, unknown> | null = null;
    const json = res.json.bind(res);
    res.json = (b: unknown) => {
      if (b && typeof b === 'object' && !Array.isArray(b)) body = b as Record<string, unknown>;
      return json(b);
    };
    res.on('finish', () => {
      if (res.statusCode >= 400 || !req.user) return;
      const data = describe(req, body);
      if (data) void trackEvent(req.user.id, 'tool', { tool, ...data }, req);
    });
    next();
  };
}
