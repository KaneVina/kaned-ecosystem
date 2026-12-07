import { useEffect, useSyncExternalStore } from 'react';
import type { StudySettingsDto } from '@kaned/shared';
import { http } from '@/lib/api';
import { onStudySettingsChange, readStudySettings, setStudySettings, studySettingsAt, withDefaults, type StudySettings } from './model';

/**
 * Study settings follow the account. The local copy stays the one the screens
 * read (no waiting, no flash); this layer reconciles it with the server's copy by
 * timestamp (newest wins), and sends each change a moment later. A failed or
 * offline save keeps the local value and is tried again on the next change or when the browser is back online.
 */
export type SyncStatus = 'idle' | 'saving' | 'synced' | 'offline';

let status: SyncStatus = 'idle';
const subs = new Set<() => void>();
const setStatus = (s: SyncStatus) => {
  if (status === s) return;
  status = s;
  subs.forEach((f) => f());
};
export const useSettingsSyncStatus = () =>
  useSyncExternalStore(
    (l) => {
      subs.add(l);
      return () => subs.delete(l);
    },
    () => status,
  );

const DEBOUNCE_MS = 600;
let timer = 0;
let dirty = false;
let inflight = false;

const body = (s: StudySettings, at: number) => ({ ...s, at });
const fromServer = (d: StudySettingsDto): { settings: StudySettings; at: number } => ({ settings: withDefaults(d), at: d.at });

async function push() {
  if (inflight) return;
  inflight = true;
  dirty = false;
  setStatus('saving');
  try {
    const { data } = await http.put<{ data: StudySettingsDto }>('/decks/settings', body(readStudySettings(), studySettingsAt()));
    // The server kept a newer copy from another device: take it.
    if (data.data.at > studySettingsAt()) {
      const r = fromServer(data.data);
      setStudySettings(r.settings, { at: r.at, fromServer: true });
    }
    setStatus(dirty ? 'saving' : 'synced');
  } catch {
    dirty = true;
    setStatus('offline');
  } finally {
    inflight = false;
    if (dirty && status === 'saving') schedule();
  }
}

function schedule() {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void push(), DEBOUNCE_MS);
}

async function reconcile() {
  try {
    const { data } = await http.get<{ data: StudySettingsDto | null }>('/decks/settings');
    const server = data.data;
    const localAt = studySettingsAt();
    if (server && server.at > localAt) {
      const r = fromServer(server);
      setStudySettings(r.settings, { at: r.at, fromServer: true });
      setStatus('synced');
    } else if (localAt > 0 && (!server || server.at < localAt)) {
      await push();
    } else {
      setStatus('synced');
    }
  } catch {
    setStatus('offline');
  }
}

/** Mount once while signed in: loads the account's settings and keeps them in step. */
export function useStudySettingsSync(signedIn: boolean) {
  useEffect(() => {
    if (!signedIn) {
      setStatus('idle');
      return;
    }
    void reconcile();
    onStudySettingsChange(() => {
      dirty = true;
      setStatus('saving');
      schedule();
    });
    const online = () => {
      if (dirty || status === 'offline') void reconcile();
    };
    window.addEventListener('online', online);
    return () => {
      window.removeEventListener('online', online);
      onStudySettingsChange(null);
      window.clearTimeout(timer);
    };
  }, [signedIn]);
}
