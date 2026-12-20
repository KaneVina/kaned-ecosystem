import { sql } from 'drizzle-orm';
import { ONLINE_WINDOW_SECONDS } from '@kaned/shared';
import { users } from '../db/schema.js';

/*
 * "Online" means the app checked in within ONLINE_WINDOW_SECONDS. One rule
 * for the admin monitoring and the dashboard's "Đang online" list.
 */

export function isOnline(lastSeenAt: Date | null | undefined) {
  return Boolean(lastSeenAt && Date.now() - lastSeenAt.getTime() < ONLINE_WINDOW_SECONDS * 1000);
}

/** The same rule as a WHERE condition on users. */
export const onlineWhere = () => sql`${users.lastSeenAt} > now() - make_interval(secs => ${ONLINE_WINDOW_SECONDS})`;
