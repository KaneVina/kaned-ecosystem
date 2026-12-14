import { useMemo, useState } from 'react';
import { Award, CircleHelp, Lock } from 'lucide-react';
import type { DeckProgress } from '@kaned/shared';
import { useMyCertificates } from '@/features/certificates/api';
import { CertificateViewer } from '@/features/certificates/CertificateViewer';
import { fmtInt } from '@/lib/format';
import { cn } from '@/lib/cn';
import type { DeckModel } from './model';

/**
 * Mastered questions as the certificate counts them: the latest answer was right (st[id].l === 1),
 * exactly what certificates.service.ts checks before issuing. Never rounded up.
 */
export function masteredCount(m: Pick<DeckModel, 'Q'>, state: DeckProgress) {
  let n = 0;
  for (const q of m.Q) if (state.st[q.id]?.l === 1) n++;
  return n;
}

/** Progress bar towards the completion certificate, shown inside the overview hero above the buttons. */
export function CertProgress({ deckId, m, state }: { deckId: string; m: Pick<DeckModel, 'Q'>; state: DeckProgress }) {
  const { data } = useMyCertificates();
  const [open, setOpen] = useState(false);
  const held = useMemo(() => {
    const done = data?.find((c) => c.deckId === deckId && c.kind === 'completion');
    if (!done) return [];
    const expert = data?.find((c) => c.kind === 'expert' && c.subjectCode === done.subjectCode);
    return expert ? [done, expert] : [done];
  }, [data, deckId]);
  const total = m.Q.length;
  const mastered = useMemo(() => masteredCount(m, state), [m, state]);
  const left = Math.max(0, total - mastered);
  // Floor, so 99.9% never shows as 100% before every question is mastered.
  const pct = total ? Math.floor((mastered / total) * 100) : 0;
  const width = total ? (mastered / total) * 100 : 0;
  const has = held.length > 0;
  const near = !has && total > 0 && mastered / total >= 0.9 && left > 0;

  let text: string;
  if (has) text = 'Bạn đã nhận chứng nhận';
  else if (!total) text = 'Bộ đề chưa có câu hỏi.';
  else if (mastered === 0) text = 'Thuộc đủ 100% câu hỏi để nhận Giấy chứng nhận hoàn thành.';
  else if (left === 0) text = 'Bạn đã thuộc đủ 100% câu hỏi, chứng nhận đang được cấp.';
  else text = `Còn ${fmtInt(left)} câu nữa để nhận chứng nhận.`;

  return (
    <div className={cn('dk-cert', has && 'is-held', near && 'is-near')}>
      <div className="dk-cert-main">
        <div className="dk-cert-line">
          <span className="dk-cert-text" aria-live="polite">
            {text}
            {near && <b className="dk-cert-near"> Sắp đạt rồi!</b>}
          </span>
          <span className="dk-cert-help" tabIndex={0} role="note" aria-label="Câu được tính là thuộc khi lần trả lời gần nhất của bạn là đúng." data-tip="Câu được tính là thuộc khi lần trả lời gần nhất của bạn là đúng." data-tip-pos="below">
            <CircleHelp className="ic ic-xs" aria-hidden />
          </span>
          {has && (
            <button type="button" className="btn btn-ghost btn-sm dk-cert-view" onClick={() => setOpen(true)}>
              <Award className="ic ic-sm" />
              Xem chứng nhận
            </button>
          )}
        </div>
        <div className="dk-cert-track" role="progressbar" aria-label="Tiến độ tới chứng nhận" aria-valuemin={0} aria-valuemax={total} aria-valuenow={mastered} aria-valuetext={`${fmtInt(mastered)} / ${fmtInt(total)} câu đã thuộc (${pct}%)`}>
          <i style={{ width: `${width}%` }} />
        </div>
        <div className="dk-cert-cap">
          <span>
            <b>{fmtInt(mastered)}</b> / {fmtInt(total)} câu đã thuộc
          </span>
          <span>{pct}%</span>
        </div>
      </div>
      <button
        type="button"
        className={cn('dk-cert-thumb', has ? 'is-open' : 'is-locked')}
        onClick={has ? () => setOpen(true) : undefined}
        disabled={!has}
        aria-label={has ? 'Xem Giấy chứng nhận hoàn thành' : 'Giấy chứng nhận hoàn thành: mở khoá khi thuộc đủ 100% câu hỏi'}
        title={has ? 'Xem chứng nhận' : 'Mở khoá ở 100%'}
      >
        <span className="dk-cert-paper" aria-hidden>
          <i />
          <i />
          <i />
          <Award className="ic dk-cert-seal" />
        </span>
        {!has && (
          <span className="dk-cert-lock" aria-hidden>
            <Lock className="ic ic-xs" />
          </span>
        )}
        <small>100%</small>
      </button>
      {has && <CertificateViewer items={held} start={0} open={open} onClose={() => setOpen(false)} />}
    </div>
  );
}
