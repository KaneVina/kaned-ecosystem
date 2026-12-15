import { useEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Award, CircleCheck, KeyRound, Layers, Lock, LockOpen, X } from 'lucide-react';
import { K_KEY_LENGTH, normaliseKKey, type DeckLockDto, type DeckSummaryDto } from '@kaned/shared';
import { Modal } from '@/components/ui/Modal';
import { http, type NormalisedApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtInt } from '@/lib/format';
import { useSubjectColor } from './colors';
import { DrawIn } from './DrawIn';

/** The deck is locked for this learner: a lock is set and neither its certificates nor a K-Key opened it. */
export const isLocked = (d: Pick<DeckSummaryDto, 'lock'>): d is { lock: DeckLockDto } => Boolean(d.lock && !d.lock.open);

/** What opens the deck, in a few words: "chứng chỉ PRF192", "K-Key", or both. */
export function lockParts(lock: DeckLockDto) {
  return { certs: lock.subjects.map((s) => s.code), key: lock.key };
}

function useUnlock(deckId: string) {
  const qc = useQueryClient();
  return useMutation<DeckLockDto, NormalisedApiError, string>({
    mutationFn: async (key) => (await http.post<DeckLockDto>(`/decks/${deckId}/unlock`, { key })).data,
    onSuccess: (lock) => {
      for (const [k, list] of qc.getQueriesData<DeckSummaryDto[]>({ queryKey: ['decks', 'list'] }))
        if (list) qc.setQueryData(k, list.map((d) => (d.id === deckId ? { ...d, lock } : d)));
      void qc.invalidateQueries({ queryKey: ['decks'] });
    },
  });
}

/** Six boxes for a K-Key: typing moves on, backspace moves back, a pasted key fills them all. Case does not matter. */
function KKeyInput({ value, onChange, onComplete, invalid, disabled }: { value: string; onChange: (v: string) => void; onComplete: (v: string) => void; invalid?: boolean; disabled?: boolean }) {
  const boxes = useRef<Array<HTMLInputElement | null>>([]);
  const focus = (i: number) => boxes.current[Math.max(0, Math.min(K_KEY_LENGTH - 1, i))]?.focus();
  useEffect(() => {
    focus(Math.min(value.length, K_KEY_LENGTH - 1));
    // Focus once, where typing goes on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const set = (next: string, at: number) => {
    const v = normaliseKKey(next);
    onChange(v);
    if (v.length === K_KEY_LENGTH) onComplete(v);
    else focus(at);
  };
  const type = (box: number, raw: string) => {
    const typed = normaliseKKey(raw);
    if (!typed) return;
    // No gaps: a character typed past the end lands in the first empty box.
    const i = Math.min(box, value.length);
    // A box takes one character; more (autofill, fast typing) flows into the boxes after it.
    const chars = value.padEnd(K_KEY_LENGTH, ' ').split('');
    typed.split('').forEach((c, k) => {
      if (i + k < K_KEY_LENGTH) chars[i + k] = c;
    });
    const joined = chars.join('');
    const filled = joined.indexOf(' ') === -1 ? joined : joined.slice(0, joined.indexOf(' '));
    set(filled, i + typed.length);
  };
  const key = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (value[i]) set(value.slice(0, i) + value.slice(i + 1), i);
      else if (i > 0) set(value.slice(0, i - 1) + value.slice(i), i - 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focus(i - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focus(i + 1);
    }
  };
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const v = normaliseKKey(e.clipboardData.getData('text'));
    if (v) set(v, v.length);
  };
  return (
    <div className={cn('kk-boxes', invalid && 'is-invalid')} role="group" aria-label="Nhập K-Key, 6 ký tự">
      {Array.from({ length: K_KEY_LENGTH }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el;
          }}
          className={cn('kk-box', value[i] && 'is-filled')}
          value={value[i] ?? ''}
          inputMode="text"
          autoCapitalize="characters"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          spellCheck={false}
          maxLength={K_KEY_LENGTH}
          disabled={disabled}
          aria-label={`Ký tự ${i + 1}`}
          onChange={(e) => type(i, e.target.value.slice(value[i] ? 1 : 0) || e.target.value)}
          onKeyDown={(e) => key(i, e)}
          onPaste={paste}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  );
}

/**
 * The unlock screen: the deck on the left (a quarter); on the right, first the certificates that
 * open it by themselves (and where to earn them), then the K-Key, as before.
 */
export function UnlockPanel({ d, onOpened, onClose }: { d: DeckSummaryDto & { lock: DeckLockDto }; onOpened: () => void; onClose?: () => void }) {
  const color = useSubjectColor(d.subject.code);
  const unlock = useUnlock(d.id);
  const [value, setValue] = useState('');
  const [done, setDone] = useState(false);
  const [shake, setShake] = useState(0);
  const lock = d.lock;
  const submit = (v: string) => {
    if (v.length !== K_KEY_LENGTH || unlock.isPending) return;
    unlock.mutate(v, {
      onSuccess: (l) => {
        if (!l.open) return;
        setDone(true);
        window.setTimeout(onOpened, 700);
      },
      onError: () => {
        setValue('');
        setShake((n) => n + 1);
      },
    });
  };
  const error = unlock.error?.message;

  const certs = lock.subjects;
  const held = certs.filter((c) => c.held).length;
  const root = useRef<HTMLDivElement>(null);
  const keyForm = (
    <form
      className="kk-form"
      onSubmit={(e) => {
        e.preventDefault();
        submit(value);
      }}
    >
      <div key={shake} className={cn(shake > 0 && 'kk-shake')} data-draw>
        <KKeyInput
          value={value}
          onChange={(v) => {
            setValue(v);
            if (unlock.isError) unlock.reset();
          }}
          onComplete={submit}
          invalid={Boolean(error)}
          disabled={unlock.isPending || done}
        />
      </div>
      <p className={cn('kk-msg', error && 'is-error', done && 'is-done')} role="status" aria-live="polite">
        {done ? 'Đã mở khoá. Đang vào bộ ôn tập…' : error ?? ''}
      </p>
      <button type="submit" className="btn btn-primary kk-go" data-draw disabled={value.length !== K_KEY_LENGTH || unlock.isPending || done}>
        {unlock.isPending ? 'Đang kiểm tra…' : done ? 'Đã mở' : 'Mở khoá'}
        {!unlock.isPending && !done && <ArrowRight className="ic ic-sm" />}
      </button>
    </form>
  );

  return (
    <div ref={root} className="kk" style={{ ['--uni' as string]: color } as CSSProperties}>
      <DrawIn root={root} />
      {onClose && (
        <button type="button" className="icon-btn kk-x" onClick={onClose} aria-label="Đóng">
          <X className="ic" />
        </button>
      )}
      <aside className="kk-deck">
        <span className="kk-code" data-draw>
          {d.subject.code}
        </span>
        <h3 data-draw>{d.title}</h3>
        <p className="kk-subj">{d.subject.nameVi}</p>
        <p className="kk-facts" data-draw>
          <Layers className="ic ic-xs" />
          {fmtInt(d.questionCount)} câu
          {d.chapterCount > 0 && <span>{fmtInt(d.chapterCount)} chương</span>}
        </p>
        <span className={cn('kk-state', done && 'is-open')} data-draw>
          {done ? <LockOpen className="ic ic-xs" /> : <Lock className="ic ic-xs" />}
          {done ? 'Đã mở khoá' : 'Đang khoá'}
        </span>
      </aside>

      <section className={cn('kk-main', certs.length > 0 && 'has-certs')}>
        {certs.length > 0 && (
          <div className="kk-auto">
            <div className="kk-auto-head" data-draw>
              <span className="kk-auto-ic" aria-hidden>
                <Award className="ic" />
              </span>
              <div>
                <h2>Tự mở khoá bằng chứng chỉ</h2>
                <p>
                  Có chứng chỉ {certs.length > 1 ? 'các môn ' : ''}
                  {certs.map((c, i) => (
                    <span key={c.id}>
                      {i > 0 ? (i === certs.length - 1 ? ' và ' : ', ') : ''}
                      <b>{c.code}</b>
                    </span>
                  ))}{' '}
                  là bộ ôn tập này tự mở, không cần K-Key. Hoàn thành bộ ôn tập của {certs.length > 1 ? 'các môn đó' : 'môn đó'} để nhận chứng chỉ.
                </p>
              </div>
            </div>
            {certs.length > 1 && (
              <p className="kk-progress" data-draw>
                <span className="kk-progress-bar" aria-hidden>
                  <i style={{ width: `${(held / certs.length) * 100}%` }} />
                </span>
                Đã có {held}/{certs.length} chứng chỉ
              </p>
            )}
            <div className="kk-certs">
              {certs.map((s) => (
                <Link key={s.id} to={`/app/subjects/${s.code}`} className={cn('kk-cert', s.held && 'is-ok')} data-draw>
                  <span className="kk-cert-ic" aria-hidden>
                    {s.held ? <CircleCheck className="ic ic-sm" /> : <Award className="ic ic-sm" />}
                  </span>
                  <span className="kk-cert-body">
                    <b>Chứng chỉ {s.code}</b>
                    <small>{s.held ? 'Bạn đã có chứng chỉ này' : s.nameVi}</small>
                  </span>
                  {!s.held && (
                    <span className="kk-cert-go">
                      Ôn để lấy
                      <ArrowRight className="ic ic-xs" />
                    </span>
                  )}
                </Link>
              ))}
            </div>
          </div>
        )}

        {certs.length > 0 && lock.key && (
          <div className="kk-divider" role="separator" data-draw>
            <span>hoặc nhập K-Key</span>
          </div>
        )}

        {lock.key &&
          (certs.length > 0 ? (
            <div className="kk-keyblock">
              <p className="kk-key-lead" data-draw>
                <KeyRound className="ic ic-xs" />
                Đã có K-Key từ admin? Nhập 6 ký tự để mở ngay.
              </p>
              {keyForm}
            </div>
          ) : (
            <div className="kk-keyblock is-only">
              <span className={cn('kk-badge', done && 'is-done')} aria-hidden data-draw>
                {done ? <LockOpen className="ic" /> : <KeyRound className="ic" />}
              </span>
              <h2 className="kk-title" data-draw>
                K-Key
              </h2>
              <p className="kk-lead" data-draw>
                Liên hệ admin để lấy K-Key cho bộ ôn tập này.
              </p>
              {keyForm}
            </div>
          ))}
      </section>
    </div>
  );
}

/** The unlock screen in a dialog; once open, goes where the learner was heading. */
export function UnlockDialog({ d, to, onClose }: { d: (DeckSummaryDto & { lock: DeckLockDto }) | null; to?: string; onClose: () => void }) {
  const navigate = useNavigate();
  const last = useRef(d);
  if (d) last.current = d;
  const shown = d ?? last.current;
  return (
    <Modal open={Boolean(d)} onClose={onClose} title={shown ? `Mở khoá ${shown.subject.code}` : 'Mở khoá'} bare className="kk-modal">
      {shown && (
        <UnlockPanel
          d={shown}
          onClose={onClose}
          onOpened={() => {
            onClose();
            navigate(to ?? `/app/flashcards/${shown.id}`);
          }}
        />
      )}
    </Modal>
  );
}
