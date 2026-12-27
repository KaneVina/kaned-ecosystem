import { VaultError } from './vault/crypto';
import { offline } from './offline';

/** Nothing on this device and no server to ask. */
export class NotKept extends Error {
  readonly code = 'OFFLINE';
  readonly status = 0;
  constructor(message = 'Phần này chưa được lưu để xem ngoại tuyến.') {
    super(message);
    this.name = 'NotKept';
  }
}

const noAnswer = (e: unknown) => {
  const s = (e as { status?: number } | null)?.status;
  return s === 0 || (s !== undefined && s >= 500);
};

/**
 * The server's answer or, when it cannot give one, what is kept on this device. `partial`: the kept copy is only part
 * of the answer (a list of the saved decks), so a server that is merely busy is not covered up with it.
 */
export async function orSaved<T>(ask: () => Promise<T>, saved: () => Promise<T | null>, options: { partial?: boolean } = {}): Promise<T> {
  if (navigator.onLine) {
    try {
      return await ask();
    } catch (e) {
      if (!noAnswer(e) || (options.partial && offline.reachable())) throw e;
      const kept = await saved().catch((bad) => {
        if (bad instanceof VaultError || bad instanceof NotKept) throw bad;
        return null;
      });
      if (kept === null) throw e;
      return kept;
    }
  }
  const kept = await saved();
  if (kept === null) throw new NotKept();
  return kept;
}

/** Query options for anything read through orSaved: it must run without a network, and again when one returns. */
export const SAVED_QUERY = { networkMode: 'always', refetchOnReconnect: 'always' } as const;
