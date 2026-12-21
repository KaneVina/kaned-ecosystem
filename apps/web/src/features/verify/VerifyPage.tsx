import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeftRight, BadgeCheck, CircleAlert, LogOut, UserRoundCheck } from 'lucide-react';
import { INVITE_CODE_LENGTH, needsVerification, studentIdError, type CurrentUserDto } from '@kaned/shared';
import { AuthLayout, FloatField, FloatSelect } from '@/features/auth/AuthLayout';
import { CodeBoxes } from '@/components/auth/CodeBoxes';
import { StudentIdHint } from '@/components/profile/StudentId';
import { useUniversities } from '@/features/catalog/queries';
import { needsOnboarding } from '@/features/onboarding/guard';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { http, toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';

/*
 * Two-step verification, after onboarding and before anything else in the app:
 *  1. school and student code, checked against the school's roster (a match fills the profile);
 *  2. a 5-character Kaned code from someone already on Kaned (their profile) or from an admin.
 */
export function VerifyPage() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const next = (location.state as { next?: string } | null)?.next ?? '/app';
  const { data: universities = [] } = useUniversities();

  const [universityId, setUniversityId] = useState(user?.universityId ?? '');
  const [studentCode, setStudentCode] = useState(user?.studentCode ?? '');
  const [sidError, setSidError] = useState('');
  const [problem, setProblem] = useState('');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [busy, setBusy] = useState(false);
  /** The student code is held by another account (masked address): move it with a code made there. */
  const [heldBy, setHeldBy] = useState<string | null>(null);
  const [moveCode, setMoveCode] = useState('');
  const [moveError, setMoveError] = useState('');
  const [shake, setShake] = useState(false);
  const uniCode = universities.find((u) => u.id === universityId)?.code;

  if (!user) return <Navigate to="/login" replace />;
  if (needsOnboarding(user)) return <Navigate to="/onboarding" replace state={{ next }} />;
  if (!needsVerification(user.verification)) return <Navigate to={next} replace />;
  const v = user.verification;

  const fail = () => {
    setShake(true);
    window.setTimeout(() => setShake(false), 450);
  };
  const done = (u: CurrentUserDto) => {
    setUser(u);
    if (!needsVerification(u.verification)) {
      toast.success('Đã xác thực tài khoản', u.verification.invitedBy ? `Bạn tham gia Kaned qua lời mời của ${u.verification.invitedBy.name}.` : undefined);
      navigate(next, { replace: true });
    }
  };

  const checkStudent = async (e: FormEvent) => {
    e.preventDefault();
    setProblem('');
    if (!universityId) {
      setProblem('Chọn trường của bạn.');
      return fail();
    }
    const format = studentIdError(studentCode, uniCode);
    if (format) {
      setSidError(format);
      return fail();
    }
    setBusy(true);
    try {
      const { data } = await http.post<{ user: CurrentUserDto }>('/auth/verify/student', { universityId, studentCode });
      setSidError('');
      done(data.user);
    } catch (error) {
      const err = toApiError(error);
      if (err.code === 'STUDENT_TAKEN') {
        setHeldBy(err.fields?.owner ?? 'một tài khoản khác');
        setSidError('');
        return;
      }
      // A wrong code is said under the field; only other problems (blocked, too many tries) get the banner.
      if (err.fields?.studentCode) setSidError(err.fields.studentCode);
      else setProblem(err.message);
      fail();
    } finally {
      setBusy(false);
    }
  };

  const moveHere = async (value = moveCode) => {
    if (value.length !== INVITE_CODE_LENGTH || busy) return;
    setBusy(true);
    setMoveError('');
    try {
      const { data } = await http.post<{ user: CurrentUserDto }>('/auth/verify/claim', { universityId, studentCode, code: value });
      done(data.user);
    } catch (error) {
      setMoveError(toApiError(error).message);
      setMoveCode('');
      fail();
    } finally {
      setBusy(false);
    }
  };

  const checkCode = async (value = code) => {
    if (value.length !== INVITE_CODE_LENGTH || busy) return;
    setBusy(true);
    setCodeError('');
    try {
      const { data } = await http.post<{ user: CurrentUserDto }>('/auth/verify/code', { code: value });
      done(data.user);
    } catch (error) {
      setCodeError(toApiError(error).message);
      setCode('');
      fail();
    } finally {
      setBusy(false);
    }
  };

  const school = universities.find((u) => u.id === user.universityId);

  return (
    <AuthLayout
      eyebrow="Xác thực tài khoản"
      title={v.student ? 'Nhập mã Kaned' : 'Xác thực sinh viên'}
      subtitle={
        v.student
          ? `Xin một mã ${INVITE_CODE_LENGTH} ký tự từ bạn bè đã dùng Kaned (trong Hồ sơ của họ) hoặc từ admin. Mỗi mã dùng được một lần, trong 5 phút.`
          : 'Xác thực sinh viên trường, chọn đúng trường và mã số sinh viên của bạn.'
      }
      steps={{ current: v.student ? 2 : 1, total: 2, labels: ['Mã số sinh viên', 'Mã Kaned'] }}
    >
      {!v.student ? (
        <form onSubmit={checkStudent} noValidate className={cn('step-pane', shake && 'shake')} aria-busy={busy}>
          {problem && (
            <div className="auth-alert" role="alert">
              <CircleAlert className="ic ic-sm" aria-hidden />
              <div>
                <p>{problem}</p>
              </div>
            </div>
          )}
          {heldBy ? (
            // Already entered: one line, with a way back to change it.
            <div className="vf-held">
              <span>
                <b>{studentCode}</b> - {universities.find((u) => u.id === universityId)?.nameVi}
              </span>
              <button type="button" onClick={() => setHeldBy(null)}>
                Sửa
              </button>
            </div>
          ) : (
          <div className="auth-fields">
            <FloatSelect id="vf-uni" label="Trường" required value={universityId} onChange={(e) => (setUniversityId(e.target.value), setHeldBy(null))}>
              <option value="" disabled>
                Chọn trường
              </option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nameVi}
                </option>
              ))}
            </FloatSelect>
            <div>
              <FloatField
                id="vf-sid"
                label="Mã số sinh viên"
                required
                autoComplete="off"
                placeholder="Ví dụ CE181515"
                value={studentCode}
                error={sidError || undefined}
                valid={Boolean(studentCode) && !studentIdError(studentCode, uniCode)}
                onChange={(e) => {
                  setStudentCode(e.target.value.replace(/\s+/g, '').toUpperCase());
                  setSidError('');
                  setHeldBy(null);
                }}
              />
              <StudentIdHint code={studentCode} universityCode={uniCode} />
            </div>
          </div>
          )}
          {heldBy ? (
            <div className="vf-move">
              <p>
                <ArrowLeftRight className="ic ic-xs" aria-hidden />
                <span>
                  Mã số này đang ở tài khoản <b>{heldBy}</b>. Nếu là tài khoản cũ của bạn, vào <b>Hồ sơ</b> của tài khoản đó tạo mã rồi nhập vào đây.
                </span>
              </p>
              <CodeBoxes value={moveCode} onChange={(c) => (setMoveCode(c), setMoveError(''))} onComplete={(c) => void moveHere(c)} invalid={Boolean(moveError)} disabled={busy} />
              {moveError && <p className="vf-msg is-error" role="alert">{moveError}</p>}
              <div className="auth-actions">
                <button type="button" className={cn('btn btn-primary btn-auth btn-block', busy && 'is-loading')} disabled={moveCode.length !== INVITE_CODE_LENGTH || busy} onClick={() => void moveHere()}>
                  Chuyển sang tài khoản này
                </button>
              </div>
            </div>
          ) : (
            <div className="auth-actions">
              <button type="submit" className={cn('btn btn-primary btn-auth btn-block', busy && 'is-loading')} disabled={busy}>
                Xác thực
              </button>
            </div>
          )}
          <p className="auth-hint vf-help">{heldBy ? 'Không phải bạn? Liên hệ admin Kaned để được xử lý.' : 'Không có trong danh sách? Liên hệ admin Kaned để được duyệt tay.'}</p>
        </form>
      ) : (
        <div className={cn('step-pane', shake && 'shake')} aria-busy={busy}>
          <div className="vf-ok">
            <span className="vf-ok-ic" aria-hidden>
              <BadgeCheck className="ic ic-sm" />
            </span>
            <div>
              <b>{user.name}</b>
              <span>
                {user.studentCode}
                {school ? ` - ${school.nameVi}` : ''}
              </span>
            </div>
            <em>Đã xác thực sinh viên</em>
          </div>
          <div className="vf-code">
            <CodeBoxes value={code} onChange={(c) => (setCode(c), setCodeError(''))} onComplete={(c) => void checkCode(c)} invalid={Boolean(codeError)} disabled={busy} />
            <p className={cn('vf-msg', codeError && 'is-error')} role="status" aria-live="polite">
              {codeError || 'Chữ hoa hay thường đều được. Mã không có chữ O, I, L và số 0, 1.'}
            </p>
          </div>
          <div className="auth-actions">
            <button type="button" className={cn('btn btn-primary btn-auth btn-block', busy && 'is-loading')} disabled={code.length !== INVITE_CODE_LENGTH || busy} onClick={() => void checkCode()}>
              <UserRoundCheck className="ic ic-sm" />
              Xác nhận
            </button>
          </div>
          <p className="auth-hint vf-help">Không có ai để xin mã? Liên hệ admin Kaned, admin có thể cấp mã hoặc duyệt tay.</p>
        </div>
      )}

      <p className="auth-switch">
        <button type="button" className="vf-out" onClick={() => void logout().then(() => navigate('/login', { replace: true }))}>
          <LogOut className="ic ic-xs" />
          Đăng xuất
        </button>
      </p>
    </AuthLayout>
  );
}

export default VerifyPage;
