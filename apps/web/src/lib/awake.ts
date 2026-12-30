/** Keeps a phone's screen from sleeping (which would pause long work). Returns the way to let it sleep again. */
export function keepAwake(): () => void {
  let over = false;
  let lock: { release(): Promise<void> } | null = null;
  const nav = navigator as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } };
  const ask = async () => {
    try {
      const got = (await nav.wakeLock?.request('screen')) ?? null;
      if (over) await got?.release();
      else lock = got;
    } catch {
      /* Not allowed right now (hidden tab, low battery): the work goes on without it. */
    }
  };
  void ask();
  return () => {
    over = true;
    void lock?.release().catch(() => undefined);
    lock = null;
  };
}
