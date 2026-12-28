// Express 4 does not forward rejected promises from async handlers, so this
// shim must be imported before the routes are registered.
import 'express-async-errors';
import { createApp } from './app.js';
import { env } from './env.js';
import { configuredProviders } from './modules/auth/oauth/providers.js';
import { sweepActivity } from './modules/activity/activity.service.js';
import { dbPoolerNote, sqlClient } from './db/index.js';
import { backfillLatestTerms } from './modules/decks/decks.service.js';
import { tick as voteTick } from './modules/votes/votes.service.js';
import { sweepNotifications } from './modules/notifications/notifications.service.js';
import { tick as remindersTick } from './modules/reminders/reminders.service.js';
import { keepAwake } from './lib/keepAwake.js';
import { sweepToolData, sweepTranscripts } from './lib/retention.js';
import { sweepApiLogs } from './modules/apiKeys/apiKeys.service.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`\n  Kaned API ready on http://localhost:${env.PORT}`);
  console.log(`  Environment : ${env.NODE_ENV}`);
  console.log(`  CORS origins: ${env.corsOrigins.join(', ')}`);
  const providers = configuredProviders().map((p) => p.label);
  console.log(`  Sign-in with: ${providers.length ? providers.join(', ') : 'password only (no provider configured)'}`);
  console.log(`  Cloudinary  : ${env.cloudinaryEnabled ? 'enabled' : 'not configured'}`);
  console.log(`  Database    : ${dbPoolerNote()}`);
  console.log(`  Keep awake  : ${env.keepAwakeUrl ? `${env.keepAwakeUrl}/health every 10 min` : 'off'}\n`);
});

// Render Free sleeps after 15 minutes without a visit: the API visits its own /health every 10 minutes.
keepAwake(env.keepAwakeUrl);

// Decks saved before "Bộ đề mới nhất" existed get their newest exam term worked out once.
setTimeout(() => {
  backfillLatestTerms()
    .then((n) => n && console.log(`  [decks] latest exam term filled in for ${n} deck(s)`))
    .catch((e: Error) => console.warn(`  [decks] latest term backfill failed: ${e.message}`));
}, 2_000).unref();

// Votes close at their deadline and warn a day before: checked every two minutes.
const votesJob = () => voteTick().catch((e: Error) => console.warn(`  [votes] tick failed: ${e.message}`));
setTimeout(votesJob, 15_000).unref();
setInterval(votesJob, 2 * 60_000).unref();
// The daily schedule notification goes out at each person's own minute, so the clock is looked at every 15 seconds.
const remindersJob = () => remindersTick().then((n) => n && console.log(`  [reminders] sent ${n}`)).catch((e: Error) => console.warn(`  [reminders] tick failed: ${e.message}`));
setTimeout(remindersJob, 5_000).unref();
setInterval(remindersJob, 15_000).unref();
setInterval(() => void sweepNotifications().catch(() => undefined), 24 * 3600_000).unref();

// Tool results (KaGit: 3 days) and votes (7 days) are deleted for good once they are older: checked every hour.
const toolSweep = () =>
  sweepToolData()
    .then((n) => (n.kagitGuides || n.votes || n.meetEvents) && console.log(`  [retention] deleted ${n.votes} vote(s), ${n.meetEvents} old meeting(s), ${n.kagitGuides} KaGit guide(s)`))
    .catch((e: Error) => console.warn(`  [retention] sweep failed: ${e.message}`));
setTimeout(toolSweep, 30_000).unref();
setInterval(toolSweep, 3600_000).unref();

// Transcripts live one day: checked at start, then every five minutes.
const transcriptSweep = () =>
  sweepTranscripts()
    .then((n) => n && console.log(`  [retention] deleted ${n} transcript(s)`))
    .catch((e: Error) => console.warn(`  [retention] transcript sweep failed: ${e.message}`));
setTimeout(transcriptSweep, 10_000).unref();
setInterval(transcriptSweep, 5 * 60_000).unref();

// Old activity history is dropped a minute after start, then every six hours.
const sweep = () =>
  sweepActivity(env.ACTIVITY_RETENTION_DAYS).catch((e: Error) => console.warn(`  [activity] sweep failed: ${e.message}`));
setTimeout(sweep, 60_000).unref();
// Kaned API call logs older than API_LOG_DAYS: checked two minutes after start, then daily.
const apiLogSweep = () =>
  sweepApiLogs()
    .then((n) => n && console.log(`  [retention] deleted ${n} API call log line(s)`))
    .catch((e: Error) => console.warn(`  [retention] API log sweep failed: ${e.message}`));
setTimeout(apiLogSweep, 120_000).unref();
setInterval(apiLogSweep, 24 * 3600_000).unref();
setInterval(sweep, 6 * 60 * 60 * 1000).unref();

async function shutdown(signal: string) {
  console.log(`\n${signal} received, shutting down.`);
  server.close();
  await sqlClient.end({ timeout: 5 });
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
