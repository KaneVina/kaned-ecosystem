/**
 * Render Free puts a web service to sleep after 15 minutes without an inbound request, and the first visit after
 * that waits about a minute. Calling our own public /health every 10 minutes keeps it awake: the request leaves
 * the server and comes back in through Render's edge, so it counts as a visit. Only where a public address is
 * known (Render sets RENDER_EXTERNAL_URL itself); nothing runs locally. Returns a function that stops it.
 * The ping also asks for one database round trip (`?db=1`), so a warm connection is waiting for the next visitor.
 */
export function keepAwake(baseUrl: string | undefined, everyMs = 10 * 60_000): () => void {
  if (!baseUrl) return () => undefined;
  const target = new URL('/health?db=1', baseUrl).toString();
  const ping = async () => {
    try {
      const res = await fetch(target, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'kaned-keep-awake' } });
      await res.arrayBuffer();
    } catch {
      // A missed ping is harmless: the next one comes before the 15 minutes are up.
    }
  };
  const timer = setInterval(() => void ping(), everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
