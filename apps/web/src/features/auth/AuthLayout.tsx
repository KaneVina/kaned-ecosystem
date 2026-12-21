import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CircleAlert, CircleCheck, ShieldCheck } from 'lucide-react';
import { Wordmark } from '@/components/ui/Wordmark';
import { cn } from '@/lib/cn';
import { AuthCanvas } from './AuthCanvas';
import { Picker } from '@/components/ui/Picker';

/** The split auth screen: the form on paper, a live preview of Kaned on the right, drawn in by three cursors. */
export function AuthLayout({
  title,
  subtitle,
  eyebrow = 'Tài khoản sinh viên',
  steps,
  children,
}: {
  title: string;
  subtitle: string;
  eyebrow?: string;
  steps?: { current: number; total: number; labels?: string[] };
  children: ReactNode;
}) {
  return (
    <section className="screen-auth">
      <div className="auth-split">
        <div className="auth-pane">
          <div className="auth-pane-head">
            <Link to="/" aria-label="Kaned — trang chủ">
              <Wordmark />
            </Link>
            <Link to="/" className="auth-back">
              <ArrowLeft className="ic ic-sm" />
              Trang chủ
            </Link>
          </div>

          <div className="auth-inner">
            <span className="auth-eyebrow">
              <ShieldCheck className="ic ic-xs" />
              {eyebrow}
            </span>
            <h1>{title}</h1>
            <p>{subtitle}</p>
            {steps && (
              <ol className="steps" aria-label={`Bước ${steps.current} trên ${steps.total}`}>
                {Array.from({ length: steps.total }, (_, i) => (
                  <li key={i} className={cn(i < steps.current - 1 && 'is-done', i === steps.current - 1 && 'is-on')} aria-current={i === steps.current - 1 ? 'step' : undefined}>
                    <i />
                    {steps.labels?.[i] && <span>{steps.labels[i]}</span>}
                  </li>
                ))}
              </ol>
            )}
            {children}
          </div>

          <p className="auth-legal">
            Khi tiếp tục, bạn đồng ý với <Link to="/">Điều khoản sử dụng</Link> và <Link to="/">Chính sách riêng tư</Link>.
          </p>
        </div>

        <AuthCanvas />
      </div>
    </section>
  );
}

interface FloatFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  valid?: boolean;
  action?: ReactNode;
  after?: ReactNode;
}

/** An input with its label above it, an optional action (show password) inside, and the error under it. */
export const FloatField = forwardRef<HTMLInputElement, FloatFieldProps>(function FloatField(
  { label, error, valid, action, after, id, className, ...rest },
  ref,
) {
  return (
    <div className={cn('ffield', error && 'invalid', valid && !error && 'valid', className)}>
      <label htmlFor={id}>
        {label}
        {rest.required && <span className="req" aria-hidden>*</span>}
      </label>
      <div className="ffield-box">
        <input ref={ref} id={id} className="finput" aria-invalid={Boolean(error) || undefined} aria-describedby={error ? `${id}-err` : undefined} {...rest} />
        {action}
        {!action && <CircleCheck className="ic ic-sm f-ok" aria-hidden />}
      </div>
      <span className="err" id={`${id}-err`} role={error ? 'alert' : undefined}>
        <CircleAlert className="ic ic-xs" />
        <span>{error}</span>
      </span>
      {after}
    </div>
  );
});

interface FloatSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string;
}

export const FloatSelect = forwardRef<HTMLSelectElement, FloatSelectProps>(function FloatSelect(
  { label, error, id, children, ...rest },
  ref,
) {
  return (
    <div className={cn('ffield', error && 'invalid')}>
      <label htmlFor={id}>
        {label}
        {rest.required && <span className="req" aria-hidden>*</span>}
      </label>
      <div className="ffield-box">
        <Picker ref={ref} id={id} className="finput" aria-invalid={Boolean(error) || undefined} {...rest}>
          {children}
        </Picker>
      </div>
      <span className="err" role={error ? 'alert' : undefined}>
        <CircleAlert className="ic ic-xs" />
        <span>{error}</span>
      </span>
    </div>
  );
});
