import { eq } from 'drizzle-orm';
import type { StudySettingsDto } from '@kaned/shared';
import { db } from '../../db/index.js';
import { deckSettings } from '../../db/schema.js';

export async function getSettings(userId: string): Promise<StudySettingsDto | null> {
  const [row] = await db.select({ data: deckSettings.data }).from(deckSettings).where(eq(deckSettings.userId, userId)).limit(1);
  return (row?.data as StudySettingsDto | undefined) ?? null;
}

/** Saves the copy unless the server already holds a newer one; returns what the server holds afterwards. */
export async function saveSettings(userId: string, incoming: StudySettingsDto): Promise<StudySettingsDto> {
  const current = await getSettings(userId);
  if (current && typeof current.at === 'number' && current.at > incoming.at) return current;
  await db
    .insert(deckSettings)
    .values({ userId, data: incoming })
    .onConflictDoUpdate({ target: deckSettings.userId, set: { data: incoming, updatedAt: new Date() } });
  return incoming;
}
