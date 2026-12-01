import { BadgeCheck, CircleAlert } from 'lucide-react';
import { parseStudentId, studentIdRule } from '@kaned/shared';
import { cn } from '@/lib/cn';

/**
 * Under the student-number field: what the system reads from it (cohort,
 * on-campus term) or, while it does not fit, the expected format.
 */
export function StudentIdHint({ code, universityCode, className }: { code: string | null | undefined; universityCode?: string | null; className?: string }) {
  const rule = studentIdRule(universityCode);
  const info = parseStudentId(code, universityCode);
  if (!code?.trim()) {
    return (
      <p className={cn('sid-hint', className)}>
        <span>
          Nhập <b>chính xác</b> mã số sinh viên để hệ thống tự xác định khoá và kỳ học. {rule.hint}
        </span>
      </p>
    );
  }
  if (!info) {
    return (
      <p className={cn('sid-hint is-bad', className)}>
        <CircleAlert className="ic ic-xs" />
        Chưa đúng định dạng. {rule.hint}
      </p>
    );
  }
  return (
    <p className={cn('sid-hint is-ok', className)}>
      <BadgeCheck className="ic ic-xs" />
      {info.cohort != null ? (
        <>
          Khoá <b>K{info.cohort}</b>
          {info.prefix ? <> · mã {info.prefix}</> : null}
          {info.onCampusTerm ? <> · học tại trường kỳ <b>{info.onCampusTerm}</b></> : null}
        </>
      ) : info.entryYear ? (
        <>
          Nhập học năm <b>{info.entryYear}</b>
        </>
      ) : (
        <>Mã hợp lệ</>
      )}
    </p>
  );
}
