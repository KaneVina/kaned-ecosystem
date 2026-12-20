import { useState } from 'react';
import { Award, KeyRound, Lock } from 'lucide-react';
import type { DeckSummaryDto } from '@kaned/shared';
import { UnlockDialog, isLocked } from './UnlockDeck';
import './decks.css';

/*
 * A locked deck's gate and lock row, shared by the deck cards on /app/flashcards
 * and the "Luyện đề môn này" rows on a subject's page.
 */

export { isLocked };

/** For a locked deck: every way in opens the unlock dialog instead, then goes on to where the learner was heading. */
export function useLockGate(d: DeckSummaryDto) {
  const [to, setTo] = useState<string | null>(null);
  const locked = isLocked(d);
  const gate = (path: string) => (e: { preventDefault: () => void; stopPropagation: () => void }) => {
    if (!locked) return;
    e.preventDefault();
    e.stopPropagation();
    setTo(path);
  };
  // Stays mounted after the deck opens, so the dialog can show it and go on.
  const dialog = locked || to ? <UnlockDialog d={to ? (d as Parameters<typeof UnlockDialog>[0]['d']) : null} to={to ?? undefined} onClose={() => setTo(null)} /> : null;
  return { locked, gate, dialog };
}

/** "Mở khoá: chứng chỉ PRF192 hoặc nhập K-Key", in place of the three study modes. */
export function LockRow({ d, onOpen, compact }: { d: DeckSummaryDto; onOpen: (e: { preventDefault: () => void; stopPropagation: () => void }) => void; compact?: boolean }) {
  const lock = d.lock!;
  const first = lock.subjects[0];
  const more = lock.subjects.length - 1;
  const label = `Mở khoá ${d.subject.code}: ${[lock.subjects.length ? `chứng chỉ ${lock.subjects.map((s) => s.code).join(', ')}` : '', lock.key ? 'nhập K-Key' : ''].filter(Boolean).join(' hoặc ')}`;
  if (compact)
    return (
      <nav className="dk-drow-quick" aria-label={label}>
        <button type="button" className="dk-drow-lock" onClick={onOpen} title={label}>
          <Lock className="ic ic-sm" />
          <span>Mở khoá</span>
        </button>
      </nav>
    );
  return (
    <nav className="dk-quick dk-lockrow" aria-label={label}>
      {first && (
        <button type="button" className="is-cert" onClick={onOpen} title={lock.subjects.map((s) => `Chứng chỉ ${s.code}: ${s.nameVi}`).join('\n')}>
          <Award className="ic ic-xs" />
          <span>
            <i className="dk-lock-pre">Chứng chỉ </i>
            {first.code}
            {more > 0 && <em>+{more}</em>}
          </span>
        </button>
      )}
      {first && lock.key && <span className="dk-lock-or">hoặc</span>}
      {lock.key && (
        <button type="button" className="is-key" onClick={onOpen} title="Nhập K-Key do admin cấp">
          <KeyRound className="ic ic-xs" />
          <span>
            <i className="dk-lock-pre">Nhập </i>K-Key
          </span>
        </button>
      )}
    </nav>
  );
}

