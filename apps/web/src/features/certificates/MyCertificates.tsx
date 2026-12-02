import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Layers } from 'lucide-react';
import { certStars, type CertificateDto } from '@kaned/shared';
import { EmptyState } from '@/components/ui/Feedback';
import { CertificateFrame } from './Certificate';
import { certTitle, CertificateViewer, DownloadButtons, useExport, useWidth } from './CertificateViewer';
import { useMyCertificates } from './api';

/** Profile tab: every certificate the learner earned, to view and download. */
export function MyCertificates() {
  const { data, isLoading } = useMyCertificates();
  const [open, setOpen] = useState<{ items: CertificateDto[]; i: number } | null>(null);
  if (isLoading) return <div className="mc-grid">{[0, 1].map((i) => <div key={i} className="mc-card is-skel" />)}</div>;
  if (!data?.length)
    return (
      <EmptyState
        title="Chưa có chứng nhận nào"
        description="Làm đúng toàn bộ câu hỏi của một bộ luyện đề để nhận Giấy chứng nhận hoàn thành. Qua môn đó (điểm và điều kiện ở Môn học) để nhận thêm Chứng chỉ chuyên gia."
        action={
          <Link className="btn btn-primary" to="/app/flashcards">
            <Layers className="ic ic-sm" />
            Mở Luyện đề
          </Link>
        }
      />
    );
  return (
    <>
      <div className="mc-grid">
        {data.map((c, i) => (
          <CertCard key={c.id} c={c} onOpen={() => setOpen({ items: data, i })} />
        ))}
      </div>
      <CertificateViewer items={open?.items ?? []} start={open?.i ?? 0} open={Boolean(open)} onClose={() => setOpen(null)} />
    </>
  );
}

function CertCard({ c, onOpen }: { c: CertificateDto; onOpen: () => void }) {
  const [box, w] = useWidth<HTMLButtonElement>();
  const { stage, busy, run } = useExport(c);
  return (
    <article className={`mc-card is-${c.kind}`}>
      <button ref={box} type="button" className="mc-thumb" onClick={onOpen} aria-label={`Xem ${certTitle(c)}`}>
        {w > 0 && <CertificateFrame c={c} width={w} />}
      </button>
      <div className="mc-meta">
        <span className="mc-kind">
          <Award className="ic ic-xs" />
          {c.kind === 'expert' ? 'Chứng chỉ chuyên gia' : 'Giấy chứng nhận hoàn thành'}
        </span>
        {c.kind === 'expert' && certStars(c.score10) > 0 && (
          <span className="mc-stars" aria-label={`${certStars(c.score10)} trên 5 sao`}>
            {'★'.repeat(certStars(c.score10))}
            <i>{'★'.repeat(5 - certStars(c.score10))}</i>
          </span>
        )}
        <h3>
          {c.subjectCode} · {c.subjectName}
        </h3>
        <p>
          Cấp ngày {new Date(c.issuedAt).toLocaleDateString('vi-VN')} · Mã {c.code}
        </p>
      </div>
      <DownloadButtons busy={busy} run={run} compact />
      {stage}
    </article>
  );
}
