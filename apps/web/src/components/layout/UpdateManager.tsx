import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useToast } from '@/providers/ToastProvider';
import { UPDATED_KEY, hasOpenWork, pageChanged, restoreScroll, startUpdater, swap, updateStore } from '@/lib/updater';

/** Waits this long for a quiet moment before offering the update itself. */
const OFFER_AFTER_MS = 20 * 60_000;

/** Applies new deploys quietly (see lib/updater.ts); offers a button only if no quiet moment comes. */
export function UpdateManager() {
  const location = useLocation();
  const toast = useToast();
  const { ready, since, nudge } = useSyncExternalStore(updateStore.subscribe, updateStore.get);
  const path = useRef(location.pathname);
  path.current = location.pathname;
  const [, tick] = useState(0);

  useEffect(() => {
    startUpdater(() => path.current);
    restoreScroll();
    try {
      if (sessionStorage.getItem(UPDATED_KEY)) {
        sessionStorage.removeItem(UPDATED_KEY);
        toast.info('Kaned vừa được cập nhật', 'Bạn đang dùng phiên bản mới nhất.');
      }
    } catch {
      /* nothing to say */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Moved to another page inside the app (not through a link): load it in the new version.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    pageChanged();
    if (updateStore.get().ready && !hasOpenWork()) swap();
  }, [location.pathname]);

  useEffect(() => {
    if (!ready) return;
    const id = window.setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(id);
  }, [ready]);

  if (!ready || !(nudge || Date.now() - since > OFFER_AFTER_MS)) return null;
  return (
    <div className="upd-pill" role="status">
      <Sparkles className="ic ic-sm" />
      <span>Có phiên bản mới của Kaned</span>
      <button type="button" onClick={() => swap()} title={hasOpenWork() ? 'Hãy lưu những gì bạn đang làm trước khi cập nhật' : undefined}>
        Cập nhật
      </button>
    </div>
  );
}
