import { Fragment, useEffect, useRef, useState } from 'react';
import { Copy, KeyRound, RefreshCw, Users } from 'lucide-react';
import { K_KEY_TTL_MS, type AdminDeckDto } from '@kaned/shared';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtInt } from '@/lib/format';
import { useDeckKey, useRotateDeckKey } from './api';

/**
 * The live K-Key of a deck, large enough to read out: a countdown to when it runs out, and a new key
 * as soon as someone uses it or time is up (read again every few seconds).
 */
export function DeckKeyPanel({ deckId }: { deckId: string }) {
  const toast = useToast();
  const { data, isLoading, isError, refetch } = useDeckKey(deckId);
  const rotate = useRotateDeckKey();
  // Count down on the server's clock: the offset between it and ours is taken once per reading.
  const offset = useRef(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (data) offset.current = new Date(data.now).getTime() - Date.now();
  }, [data]);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, []);
  const left = data ? Math.max(0, new Date(data.expiresAt).getTime() - (now + offset.current)) : 0;
  useEffect(() => {
    if (data && left === 0) void refetch();
    // Ask for the next key the moment this one runs out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left === 0, data?.key]);

  // A key that changed without running out was just used by someone.
  const lastKey = useRef<string | null>(null);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (!data) return;
    if (lastKey.current && lastKey.current !== data.key) {
      setFlash(true);
      const t = window.setTimeout(() => setFlash(false), 900);
      lastKey.current = data.key;
      return () => window.clearTimeout(t);
    }
    lastKey.current = data.key;
  }, [data]);

  if (isLoading) return <div className="kkp kkp-loading" aria-busy="true" />;
  if (isError || !data) return <p className="muted">Không đọc được K-Key. Kiểm tra bộ đề đã bật mở khoá bằng K-Key chưa.</p>;

  const s = Math.ceil(left / 1000);
  const pct = Math.min(100, (left / K_KEY_TTL_MS) * 100);
  const low = s <= 30;
  return (
    <div className={cn('kkp', flash && 'is-new')}>
      <div className="kkp-plate">
        <div className="kkp-key" aria-label={`K-Key ${data.key.split('').join(' ')}`}>
          {data.key.split('').map((c, i) => (
            <Fragment key={`${data.key}-${i}`}>
              {i === 3 && <i aria-hidden />}
              <span style={{ animationDelay: `${i * 35}ms` }}>{c}</span>
            </Fragment>
          ))}
        </div>
        <div className={cn('kkp-time', low && 'is-low')}>
          <small>{flash ? 'Vừa có người dùng mã, đã đổi mã mới' : 'Mã tự đổi sau'}</small>
          <b>
            {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}
          </b>
          <span className="kkp-bar" aria-hidden>
            <i style={{ width: `${pct}%` }} />
          </span>
        </div>
      </div>
      <div className="kkp-foot">
        <span className="kkp-used">
          <Users className="ic ic-sm" />
          <span>
            <b>{fmtInt(data.unlocked)}</b> người đã mở bằng K-Key
          </span>
        </span>
        <span className="kkp-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={rotate.isPending}
            onClick={() => rotate.mutateAsync(deckId).catch((e) => toast.error('Không đổi được', toApiError(e).message))}
          >
            <RefreshCw className={cn('ic ic-sm', rotate.isPending && 'spin')} />
            Đổi mã
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() =>
              navigator.clipboard
                ?.writeText(data.key)
                .then(() => toast.success('Đã sao chép K-Key', data.key))
                .catch(() => toast.error('Không sao chép được'))
            }
          >
            <Copy className="ic ic-sm" />
            Sao chép
          </button>
        </span>
      </div>
    </div>
  );
}

/** The K-Key of one deck in a dialog, opened from the deck list. */
export function DeckKeyDialog({ deck, onClose }: { deck: AdminDeckDto | null; onClose: () => void }) {
  const last = useRef(deck);
  if (deck) last.current = deck;
  const d = deck ?? last.current;
  return (
    <Modal
      open={Boolean(deck)}
      onClose={onClose}
      size="sm"
      title={
        <span className="kkp-head">
          <span className="kkp-head-ic" aria-hidden>
            <KeyRound className="ic ic-sm" />
          </span>
          K-Key
        </span>
      }
      description={d ? <span className="clamp-1">{d.title}</span> : undefined}
    >
      {deck && <DeckKeyPanel deckId={deck.id} />}
    </Modal>
  );
}
