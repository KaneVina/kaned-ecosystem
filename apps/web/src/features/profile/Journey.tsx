import { useCallback, useMemo, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Flag, GraduationCap, Plus } from 'lucide-react';
import { parseStudentId, termAt, termCode, termIndex, type CurrentUserDto } from '@kaned/shared';
import { Avatar } from '@/components/ui/Avatar';
import { useCurriculum } from '@/features/catalog/queries';
import { useGradeDraft } from '@/features/grades/queries';
import { termLabel, termsFromNow, useOutlook } from '@/features/subjects/outlook';
import { cn } from '@/lib/cn';

/*
 * "Hành trình tốt nghiệp": the road from entry to the last term allowed on campus, drawn like Kaned's
 * illustrations (an amber ribbon on grid paper). One dot per term; the student's own photo marks
 * this term, a cap the term the graduation plan finishes, a red flag the deadline.
 */

const H = 196;
const MID = 100;
/** Height of the road at p (0…1), in px. */
const roadY = (p: number) => MID + 26 * Math.sin(p * Math.PI * 2.1 + 0.5);

function roadPath(to: number) {
  const pts: string[] = [];
  for (let k = 0; k <= 100; k++) {
    const p = (k / 100) * to;
    pts.push(`${(p * 1000).toFixed(1)} ${roadY(p).toFixed(1)}`);
  }
  return `M${pts.join(' L')}`;
}

type Mark = { key: string; p: number; kind: 'start' | 'now' | 'goal' | 'end'; title: string; when: string };

export function Journey({ user, onEdit }: { user: CurrentUserDto; onEdit: (field?: string) => void }) {
  const majorId = user.majorId ?? '';
  const { data: curriculum } = useCurriculum(majorId || undefined);
  const subjects = useMemo(() => curriculum?.subjects ?? [], [curriculum]);
  const byId = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const criteriaFor = useCallback((id: string) => byId.get(id), [byId]);
  const grades = useGradeDraft(criteriaFor);
  const { deadline, expected } = useOutlook({
    userId: user.id,
    majorId,
    studentCode: user.studentCode,
    universityCode: user.university?.code,
    subjects,
    plannerGrades: grades.plannerGrades,
    draft: grades.draft,
    passMark: curriculum?.major.passMark ?? 5,
  });
  const entry = parseStudentId(user.studentCode, user.university?.code)?.entryYear ?? null;

  if (!deadline || !entry) {
    if (user.university?.code !== 'FPTU' || user.studentCode) return null;
    return (
      <section className="panel pfj is-empty" aria-labelledby="pfj-h">
        <div>
          <h2 id="pfj-h">Hành trình tốt nghiệp</h2>
          <p>Thêm mã số sinh viên để Kaned vẽ đường từ kỳ nhập học tới hạn chót tại trường, và kỳ bạn dự kiến tốt nghiệp.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => onEdit('pf-sid')}>
          <Plus className="ic ic-sm" />
          Thêm mã số sinh viên
        </button>
      </section>
    );
  }

  const now = termAt();
  const at = termIndex(now)!;
  const first = termIndex(`FA${String(entry % 100).padStart(2, '0')}`)!;
  const endAt = termIndex(deadline)!;
  const goalAt = expected ? termIndex(expected)! : null;
  const last = Math.max(endAt, goalAt ?? 0, at);
  const span = Math.max(1, last - first);
  const pos = (i: number) => Math.min(1, Math.max(0, (i - first) / span));
  const left = termsFromNow(deadline);
  const slack = goalAt !== null ? endAt - goalAt : null;

  const marks: Mark[] = [
    { key: 'start', p: 0, kind: 'start' as const, title: 'Nhập học', when: termLabel(termCode(first)) },
    { key: 'now', p: pos(at), kind: 'now' as const, title: 'Bạn đang ở đây', when: termLabel(now) },
    ...(goalAt !== null && goalAt !== at ? [{ key: 'goal', p: pos(goalAt), kind: 'goal' as const, title: 'Dự kiến tốt nghiệp', when: termLabel(expected!) }] : []),
    ...(endAt !== at ? [{ key: 'end', p: pos(endAt), kind: 'end' as const, title: 'Hạn chót tại trường', when: termLabel(deadline) }] : []),
  ].sort((a, b) => a.p - b.p);
  const terms = Array.from({ length: span + 1 }, (_, k) => first + k);

  return (
    <section className="panel pfj" aria-labelledby="pfj-h">
      <header className="pfj-head">
        <div>
          <h2 id="pfj-h">Hành trình tốt nghiệp</h2>
          <p>
            {left > 0 ? `Còn ${left} kỳ tới hạn chót tại trường.` : left === 0 ? 'Kỳ này là hạn chót tại trường.' : 'Đã qua hạn chót tại trường.'}
            {expected && slack !== null && (
              <>
                {' '}
                Theo lộ trình, bạn tốt nghiệp vào {termLabel(expected)}
                {slack > 0 ? `, sớm hơn hạn chót ${slack} kỳ.` : slack === 0 ? ', đúng kỳ hạn chót.' : `, trễ ${-slack} kỳ so với hạn chót.`}
              </>
            )}
          </p>
        </div>
        <Link className="btn btn-secondary btn-sm" to="/app/tools/pathway">
          Xem lộ trình
        </Link>
      </header>

      <div className="pfj-map" style={{ height: H } as CSSProperties}>
        <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden>
          <path d={roadPath(1)} className="pfj-road" vectorEffect="non-scaling-stroke" />
          <path d={roadPath(pos(at))} className="pfj-done-under" vectorEffect="non-scaling-stroke" />
          <path d={roadPath(pos(at))} className="pfj-done" vectorEffect="non-scaling-stroke" />
        </svg>
        {terms.map((i) => (
          <i
            key={i}
            className={cn('pfj-dot', i < at && 'is-past', i === at && 'is-now')}
            style={{ left: `${pos(i) * 100}%`, top: roadY(pos(i)) }}
            title={termLabel(termCode(i))}
          />
        ))}
        {marks.map((m, k) => {
          const side = k % 2 === 0 ? 'below' : 'above';
          const align = m.p < 0.12 ? 'start' : m.p > 0.86 ? 'end' : 'mid';
          return (
            <div key={m.key} className={cn('pfj-mark', `is-${m.kind}`, `is-${side}`, `al-${align}`)} style={{ left: `${m.p * 100}%`, top: roadY(m.p) }}>
              <span className="pfj-pin" aria-hidden>
                {m.kind === 'now' ? <Avatar name={user.name} src={user.avatarUrl} size="sm" /> : m.kind === 'goal' ? <GraduationCap className="ic" /> : m.kind === 'end' ? <Flag className="ic" /> : null}
              </span>
              <span className="pfj-lab">
                <b>{m.title}</b>
                {m.when}
              </span>
            </div>
          );
        })}
      </div>
      <ul className="pfj-legend">
        {marks.map((m) => (
          <li key={m.key} className={`is-${m.kind}`}>
            <span className="pfj-key" aria-hidden>
              {m.kind === 'goal' ? <GraduationCap className="ic" /> : m.kind === 'end' ? <Flag className="ic" /> : null}
            </span>
            <b>{m.title}</b> {m.when}
          </li>
        ))}
      </ul>
    </section>
  );
}
