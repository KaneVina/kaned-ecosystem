import { useMemo, useState } from 'react';
import { Award } from 'lucide-react';
import { CertificateFrame } from './Certificate';
import { certTitle, CertificateViewer, useWidth } from './CertificateViewer';
import { useMyCertificates } from './api';

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

/**
 * Top of a deck's Overview once the learner holds its completion certificate: a congratulation card with a
 * thumbnail of the certificate. A certificate is kept for good, so this stays on every later visit.
 * Opening it only shows the viewer (PDF and PNG downloads there); nothing is shared anywhere.
 */
export function CompletionBanner({ deckId }: { deckId: string }) {
  const { data } = useMyCertificates();
  const [open, setOpen] = useState(false);
  const [box, w] = useWidth<HTMLButtonElement>();
  const items = useMemo(() => {
    const done = data?.find((c) => c.deckId === deckId && c.kind === 'completion');
    if (!done) return [];
    // The expert certificate of the same subject rides along as a second tab in the viewer.
    const expert = data?.find((c) => c.kind === 'expert' && c.subjectCode === done.subjectCode);
    return expert ? [done, expert] : [done];
  }, [data, deckId]);
  const c = items[0];
  if (!c) return null;
  return (
    <>
      <section className="cb" aria-label="Chúc mừng hoàn thành bộ đề">
        <span className="cb-deco cb-deco-a" aria-hidden="true" />
        <span className="cb-deco cb-deco-b" aria-hidden="true" />
        <span className="cb-deco cb-deco-c" aria-hidden="true" />
        <div className="cb-text">
          <div className="cb-brand" aria-hidden="true">
            <b>KANED</b>
            <span>ECOSYSTEM</span>
          </div>
          <h2>
            Chúc mừng bạn đã nhận Giấy chứng nhận hoàn thành {c.subjectCode} · {c.subjectName}!
          </h2>
          <p className="cb-info">
            {c.questionCount} câu · {c.chapterCount} chương <i aria-hidden="true">|</i> Hoàn thành: {fmtDate(c.issuedAt)}
          </p>
          <button type="button" className="btn btn-primary cb-btn" onClick={() => setOpen(true)}>
            <Award className="ic ic-sm" />
            Xem chứng nhận
          </button>
        </div>
        <button ref={box} type="button" className="cb-thumb" onClick={() => setOpen(true)} aria-label={`Xem ${certTitle(c)} của ${c.holderName}, cấp ngày ${fmtDate(c.issuedAt)}`}>
          {w > 0 && <CertificateFrame c={c} width={w} />}
        </button>
      </section>
      <CertificateViewer items={items} start={0} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
