import { useMemo } from 'react';
import type { TimetableClassDetailDto } from '@kaned/shared';
import { useTermExams } from './api';
import { ClassExams, ExamTarget } from './TimetableAdmin';

/**
 * Exams by subject for a whole term: one FAP exam table, each row matched to a subject by "Môn thi", and every
 * class studying that subject gets it. Exam rooms go by list, so learners enter their own room.
 */
export function TermExams({ universityId, term }: { universityId: string; term: string }) {
  const { data, isLoading, isError, refetch } = useTermExams(universityId, term);
  // The exam editor works on a class; the term stands in as one class holding all its subjects.
  const detail = useMemo<TimetableClassDetailDto | null>(
    () =>
      data
        ? {
            class: {
              id: `term-${term}`,
              universityId,
              termCode: term,
              code: term,
              major: null,
              termNo: null,
              subjects: data.subjects.map((s) => ({ id: s.id, code: s.code, name: s.name, nameVi: s.nameVi, sessions: 0, exams: data.exams.filter((e) => e.subject.id === s.id).length, firstDate: null, lastDate: null, lecturers: [] })),
              sessions: 0,
              exams: data.exams.length,
            },
            term: data.term,
            sessions: [],
            exams: data.exams,
            settings: data.settings,
            terms: data.terms,
            today: data.today,
            lecturerLinks: [],
          }
        : null,
    [data, term, universityId],
  );
  if (isLoading) return <div className="tta-skel" aria-busy="true" />;
  if (isError || !data || !detail)
    return (
      <p className="tta-note is-error" role="alert">
        Chưa tải được lịch thi.{' '}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refetch()}>
          Thử lại
        </button>
      </p>
    );
  return (
    <section className="tte" aria-label={`Lịch thi theo môn kỳ ${term}`}>
      <header className="tte-head">
        <div>
          <h2>Lịch thi theo môn · {term}</h2>
          <p>Mỗi buổi thi áp dụng cho mọi lớp học môn đó trong kỳ. Phòng thi chia theo danh sách nên sinh viên tự nhập phòng của mình.</p>
        </div>
      </header>
      {data.subjects.length > 0 && (
        <ul className="tte-subjects" aria-label="Môn trong kỳ">
          {data.subjects.map((s) => {
            const n = data.exams.filter((e) => e.subject.id === s.id).length;
            return (
              <li key={s.id} className={n ? 'has-exams' : undefined} title={s.classes.length ? `Lớp: ${s.classes.join(', ')}` : undefined}>
                <b>{s.code}</b>
                <small>
                  {s.classes.length} lớp · {n ? `${n} buổi thi` : 'chưa có lịch thi'}
                </small>
              </li>
            );
          })}
        </ul>
      )}
      <ExamTarget.Provider value={{ url: `/universities/${universityId}/terms/${term}/exams`, label: `mọi lớp kỳ ${term}` }}>
        <ClassExams detail={detail} readOnly={!data.term.writable} />
      </ExamTarget.Provider>
    </section>
  );
}
