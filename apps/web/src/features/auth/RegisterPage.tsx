import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { registerSchema, STUDY_YEARS, studentIdError, type RegisterInput } from '@kaned/shared';
import { AuthLayout, FloatField, FloatSelect } from './AuthLayout';
import { ProviderButtons } from './ProviderButtons';
import { UI } from '@/features/onboarding/copy';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { useMajors, useUniversities } from '@/features/catalog/queries';
import { http, toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { StudentIdHint } from '@/components/profile/StudentId';
import { useAuthConfig } from './oauth';
import { OtpInput, ResendButton, useCountdown } from '@/components/auth/OtpInput';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 0–4: length, mixed case, digits, symbols. */
function strength(pw: string) {
  if (pw.length < 8) return pw ? 1 : 0;
  let s = 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 14) s++;
  return Math.min(4, s);
}
const STRENGTH_WORD = ['', 'Quá ngắn', 'Tạm được', 'Khá mạnh', 'Rất mạnh'];

export function RegisterPage() {
  const { register: signUp } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const cd = useCountdown();
  const { data: config } = useAuthConfig();
  const [back, setBack] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [shake, setShake] = useState(false);

  const form = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { signupToken: '', name: '', email: '', password: '', universityId: null, majorId: null, year: 3, studentCode: '', secondaryEmail: '', birthDate: '', gender: '', phone: '' },
  });
  const { errors, isSubmitting } = form.formState;
  const [name, email, password, universityId, studentCode] = form.watch(['name', 'email', 'password', 'universityId', 'studentCode']);
  const level = strength(password ?? '');

  const { data: universities = [] } = useUniversities();
  const { data: majors = [] } = useMajors(universityId ?? undefined);
  const uniCode = universities.find((u) => u.id === universityId)?.code;

  const fail = () => {
    setShake(true);
    setTimeout(() => setShake(false), 450);
  };

  const go = (n: 1 | 2 | 3 | 4) => {
    setBack(n < step);
    setStep(n);
  };
  /** Step 1 → 2: mail a code to the address. */
  const sendCode = async () => {
    if (!(await form.trigger(['name', 'email']))) return fail();
    if (config && !config.emailOtp) return go(3);
    setSending(true);
    try {
      const { data } = await http.post<{ resendAfter: number }>('/auth/register/start', { name: form.getValues('name'), email: form.getValues('email') });
      cd.start(data.resendAfter ?? 60);
      setCode('');
      setCodeErr('');
      go(2);
    } catch (error) {
      const err = toApiError(error);
      if (err.fields?.email) form.setError('email', { message: err.fields.email });
      toast.error('Chưa gửi được mã', err.message);
      fail();
    } finally {
      setSending(false);
    }
  };
  /** Step 2 → 3: the code buys a sign-up pass. */
  const checkCode = async (v = code) => {
    if (v.length !== 6) return;
    setChecking(true);
    setCodeErr('');
    try {
      const { data } = await http.post<{ signupToken: string }>('/auth/register/verify', { email: form.getValues('email'), code: v });
      form.setValue('signupToken', data.signupToken);
      go(3);
    } catch (error) {
      setCodeErr(toApiError(error).message);
      setCode('');
      fail();
    } finally {
      setChecking(false);
    }
  };
  /** Step 3 → 4: password. */
  const next = async () => {
    if (await form.trigger(['password'])) go(4);
    else fail();
  };

  const onSubmit = form.handleSubmit(
    async (values) => {
      const sidErr = values.universityId || values.majorId ? studentIdError(values.studentCode, uniCode) : null;
      if (sidErr) {
        form.setError('studentCode', { message: sidErr });
        fail();
        return;
      }
      try {
        await signUp(values);
        toast.success(`Chào ${values.name.trim().split(/\s+/).slice(-1)[0]}!`, 'Tài khoản của bạn đã sẵn sàng.');
        navigate('/app', { replace: true });
      } catch (error) {
        const err = toApiError(error);
        if (err.fields) {
          for (const [f, m] of Object.entries(err.fields)) form.setError(f as keyof RegisterInput, { message: m });
          if (err.fields.email || err.fields.name) setStep(1);
          else if (err.fields.password) setStep(3);
        }
        toast.error('Chưa tạo được tài khoản', err.message);
        fail();
      }
    },
    () => fail(),
  );

  return (
    <AuthLayout
      eyebrow="Tạo tài khoản"
      title="Tham gia Kaned"
      subtitle="Miễn phí cho sinh viên. Dùng chung cho thư viện và mọi công cụ."
      steps={{ current: step, total: 4 }}
    >
      <form onSubmit={onSubmit} noValidate className={cn(shake && 'shake')}>
        {step === 1 ? (
          <div className={cn('step-pane', back && 'back')} key="s1">
            <div className="auth-fields">
              <FloatField id="name" required label="Họ và tên" autoComplete="name" error={errors.name?.message} valid={(name ?? '').trim().length >= 2} {...form.register('name')} />
              <FloatField id="email" required type="email" label="Email sinh viên" autoComplete="email" error={errors.email?.message} valid={EMAIL_RE.test(email ?? '')} {...form.register('email')} />

            </div>
            <div className="auth-actions">
              <button type="button" className={cn('btn btn-primary btn-auth btn-block', sending && 'is-loading')} onClick={sendCode}>
                {config && !config.emailOtp ? 'Tiếp tục' : 'Gửi mã xác minh'}
                <ArrowRight className="ic ic-sm" />
              </button>
            </div>
          </div>
        ) : step === 2 ? (
          <div className={cn('step-pane', back && 'back')} key="s2">
            <p className="otp-lead">
              Nhập mã 6 chữ số Kaned vừa gửi tới <b>{email}</b>. Không thấy thư thì xem thư mục <b>Spam</b> hoặc <b>Junk</b>.
            </p>
            <OtpInput value={code} onChange={setCode} onComplete={(v) => void checkCode(v)} invalid={Boolean(codeErr)} disabled={checking} />
            {codeErr && <p className="verify-err otp-err" role="alert">{codeErr}</p>}
            <div className="otp-resend-row">
              <ResendButton wait={cd.left} onResend={sendCode} busy={sending} />
              <button type="button" className="otp-resend" onClick={() => go(1)}>Đổi email</button>
            </div>
            <div className="auth-actions">
              <button type="button" className={cn('btn btn-primary btn-auth btn-block', checking && 'is-loading')} disabled={code.length !== 6} onClick={() => void checkCode()}>
                Xác minh
              </button>
            </div>
          </div>
        ) : step === 3 ? (
          <div className={cn('step-pane', back && 'back')} key="s3">
            <p className="otp-lead is-ok">Email đã được xác minh. Tạo mật khẩu để hoàn tất.</p>
            <div className="auth-fields">
              <FloatField
                id="password"
                required
                type={showPassword ? 'text' : 'password'}
                label="Mật khẩu (ít nhất 8 ký tự)"
                autoComplete="new-password"
                error={errors.password?.message}
                action={
                  <button type="button" className="f-act" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
                    {showPassword ? <EyeOff className="ic ic-sm" /> : <Eye className="ic ic-sm" />}
                  </button>
                }
                after={
                  password ? (
                    <div className={cn('pw-meter', `s${level}`)}>
                      <span className="bars">
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                      <span>{STRENGTH_WORD[level]}</span>
                    </div>
                  ) : null
                }
                {...form.register('password')}
              />
            </div>
            <div className="auth-actions">
              <button type="button" className="btn btn-primary btn-auth btn-block" onClick={next}>
                Tiếp tục
                <ArrowRight className="ic ic-sm" />
              </button>
            </div>
          </div>
        ) : (
          <div className="step-pane" key="s4">
            <div className="auth-fields">
              <FloatSelect
                id="universityId"
                label="Trường"
                required
                error={errors.universityId?.message}
                {...form.register('universityId', { onChange: () => form.setValue('majorId', null) })}
              >
                <option value="" disabled />
                {universities.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </FloatSelect>
              <FloatSelect id="majorId" label="Ngành" required disabled={!universityId} error={errors.majorId?.message} {...form.register('majorId')}>
                <option value="" disabled />
                {majors.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nameVi} — {m.name}
                  </option>
                ))}
              </FloatSelect>
              <div>
                <FloatField
                  id="studentCode"
                  label="Mã số sinh viên"
                  autoComplete="off"
                  required
                  error={errors.studentCode?.message}
                  valid={Boolean(studentCode) && !studentIdError(studentCode, uniCode)}
                  {...form.register('studentCode', { setValueAs: (v: string) => (v ?? '').replace(/\s+/g, '').toUpperCase() })}
                />
                <StudentIdHint code={studentCode} universityCode={uniCode} />
              </div>
              <div className="year-pills" role="radiogroup" aria-label="Năm học">
                {STUDY_YEARS.map((y) => (
                  <label key={y}>
                    <input type="radio" value={y} {...form.register('year')} />
                    <span>Năm {y}</span>
                  </label>
                ))}
              </div>
              <details className="sid-more">
                <summary>Thông tin thêm</summary>
                <div className="auth-fields">
                  <FloatField id="secondaryEmail" type="email" label="Email phụ" autoComplete="email" error={errors.secondaryEmail?.message} {...form.register('secondaryEmail')} />
                  <FloatField id="birthDate" type="date" label="Ngày sinh" error={errors.birthDate?.message} {...form.register('birthDate')} />
                  <FloatSelect id="gender" label="Giới tính" error={errors.gender?.message} {...form.register('gender')}>
                    <option value="" />
                    <option value="MALE">Nam</option>
                    <option value="FEMALE">Nữ</option>
                    <option value="OTHER">Khác</option>
                  </FloatSelect>
                  <FloatField id="phone" type="tel" label="Số điện thoại" autoComplete="tel" error={errors.phone?.message} {...form.register('phone')} />
                </div>
              </details>
            </div>
            <div className="auth-actions">
              <button
                type="button"
                className="btn btn-secondary btn-auth"
                onClick={() => go(3)}
              >
                <ArrowLeft className="ic ic-sm" />
                Quay lại
              </button>
              <button type="submit" className={cn('btn btn-primary btn-auth', isSubmitting && 'is-loading')} style={{ flex: 1 }}>
                Tạo tài khoản
              </button>
            </div>
          </div>
        )}

        <ProviderButtons divider="hoặc đăng ký nhanh với" />

        <p className="auth-onb-note">{UI.authNote}</p>

        <p className="auth-switch">
          Đã có tài khoản? <Link to="/login" className="link">Đăng nhập</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
