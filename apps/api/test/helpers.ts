import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import dotenv from 'dotenv';

const here = dirname(fileURLToPath(import.meta.url));
export const API_DIR = join(here, '..');
export const MIGRATIONS = join(API_DIR, 'drizzle');

/** The API's .env (DATABASE_URL, secrets); tests skip when there is no database to use. */
export function apiEnv(): Record<string, string> | null {
  try {
    const parsed = dotenv.parse(readFileSync(join(API_DIR, '.env')));
    const url = process.env.DATABASE_URL ?? parsed.DATABASE_URL;
    return url ? { ...parsed, DATABASE_URL: url } : null;
  } catch {
    return process.env.DATABASE_URL ? { DATABASE_URL: process.env.DATABASE_URL } : null;
  }
}

/** A throwaway database next to the configured one; dropped by `drop()`. */
export async function tempDatabase(baseUrl: string) {
  const name = `kaned_test_${randomBytes(4).toString('hex')}`;
  const admin = postgres(baseUrl, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  const u = new URL(baseUrl);
  u.pathname = `/${name}`;
  const url = u.toString();
  const sql = postgres(url, { max: 4, onnotice: () => {} });
  return {
    url,
    sql,
    /** Applies migrations up to and including `lastTag` (all when omitted). */
    async migrate(lastTag?: string) {
      let folder = MIGRATIONS;
      if (lastTag) {
        folder = mkdtempSync(join(tmpdir(), 'kaned-mig-'));
        cpSync(MIGRATIONS, folder, { recursive: true });
        const journal = JSON.parse(readFileSync(join(folder, 'meta/_journal.json'), 'utf8')) as { entries: Array<{ tag: string }> };
        const end = journal.entries.findIndex((e) => e.tag === lastTag);
        journal.entries = journal.entries.slice(0, end + 1);
        writeFileSync(join(folder, 'meta/_journal.json'), JSON.stringify(journal));
      }
      await migrate(drizzle(sql), { migrationsFolder: folder });
    },
    async drop() {
      await sql.end({ timeout: 5 });
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end({ timeout: 5 });
    },
  };
}
