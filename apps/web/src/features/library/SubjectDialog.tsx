import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { assessmentGroups, describeCompletion, describeCriterion, isAssessmentPart } from '@kaned/shared';
import { Modal } from '@/components/ui/Modal';
import { ErrorState, Skeleton } from '@/components/ui/Feedback';
import { useSubject } from '@/features/catalog/queries';
import { useAuth } from '@/providers/AuthProvider';

/** A subject's basics over the document page; the full page is one more click. */
const DIFF = ['', 'Dễ', 'Vừa', 'Khá khó', 'Khó', 'Rất khó'];
const fmt = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

export function SubjectDialog({ code, onClose }: { code: string | null; onClose: () => void }) {
  const { data, isLoading, isError, refetch } = useSubject(code ?? undefined);
  const { user } = useAuth();
  const mine = data?.majors.find((m) => m.major.id === user?.majorId) ?? (data?.majors.length === 1 ? data.majors[0] : undefined);
  const scheme = data?.assessmentScheme ?? [];
  const groups = assessmentGroups(scheme);
  return (
    <Modal
      open={Boolean(code)}
      onClose={onClose}
      title="Môn học"
      size="md"
      className="subj-dialog"
      footer={
        data ? (
          <Link to={`/app/subjects/${data.code}`} className="btn btn-secondary" onClick={onClose}>
            Xem chi tiết môn học
            <ArrowRight className="ic ic-sm" />
          </Link>
        ) : undefined
      }
    >
      {isLoading ? (
        <Skeleton style={{ height: 220, borderRadius: 12 }} />
      ) : isError || !data ? (
        <ErrorState title="Không mở được môn học" onRetry={() => void refetch()} />
      ) : (
        <div className="subj-dlg">
          <header>
            <span className="subj-code">{data.code}</span>
            <h2>{data.nameVi || data.name}</h2>
            {data.nameVi && data.name !== data.nameVi && <p className="subj-en">{data.name}</p>}
          </header>
          <dl className="subj-facts">
            <div>
              <dt>Tín chỉ</dt>
              <dd>{data.credits}</dd>
            </div>
            {mine?.termNo && (
              <div>
                <dt>Kỳ</dt>
                <dd>Kỳ {mine.termNo}</dd>
              </div>
            )}
            {data.difficulty ? (
              <div>
                <dt>Độ khó</dt>
                <dd>
                  {DIFF[data.difficulty]} ({data.difficulty}/5)
                </dd>
              </div>
            ) : null}
            <div>
              <dt>Tài liệu</dt>
              <dd>{data.documentCount}</dd>
            </div>
          </dl>
          {data.description && <p className="subj-desc">{data.description}</p>}
          <ul className="subj-list">
            <li>
              <b>Điều kiện học:</b>{' '}
              {data.prerequisites.length ? data.prerequisites.map((p) => `${p.subject.code}${p.minScore != null ? ` ≥ ${fmt(p.minScore)}` : ''}`).join(', ') : 'không có môn tiên quyết'}
            </li>
            {scheme.length > 0 && (
              <li>
                <b>Cách tính điểm:</b>{' '}
                {scheme
                  .filter((i) => !isAssessmentPart(i, groups))
                  .map((i) => {
                    const kids = groups.get(i.id);
                    const rule = describeCompletion(i);
                    return `${i.name} ${fmt(i.weight)}%${kids ? ` (${kids.map((k) => k.name).join(' + ')})` : ''}${rule ? ` ${rule}` : ''}`;
                  })
                  .join('; ')}
              </li>
            )}
            {data.passCriteria?.length > 0 && (
              <li>
                <b>Điều kiện qua môn:</b> {data.passCriteria.map(describeCriterion).join('; ')}
              </li>
            )}
            {data.coursera && (
              <li>
                <b>Coursera:</b> cần chứng chỉ để thi{data.coursera === 'bonus' ? '; xong đúng hạn lần đầu được +1 điểm' : ''}
                {data.courseraUrl && (
                  <>
                    {' '}
                    <a href={data.courseraUrl} target="_blank" rel="noopener noreferrer">
                      Truy cập khoá học
                    </a>
                  </>
                )}
              </li>
            )}
            {data.block3Rare && <li>Ít hoặc không có lớp block 3.</li>}
          </ul>
        </div>
      )}
    </Modal>
  );
}
