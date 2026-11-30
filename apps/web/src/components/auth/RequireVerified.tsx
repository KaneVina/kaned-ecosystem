import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import type { CurrentUserDto } from '@kaned/shared';
import { useAuth } from '@/providers/AuthProvider';
import { http, toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { OtpInput, ResendButton, useCountdown } from './OtpInput';

/** Tools open only for accounts whose email is proven; others verify here with a code. */
export function RequireVerified() {
  const { user, setUser } = useAuth();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const cd = useCountdown();
  if (!user || user.emailVerified) return <Outlet />;

  const send = async () => {
    setBusy(true);
    setErr('');
    try {
      const { data } = await http.post<{ resendAfter?: number; verified?: boolean }>('/auth/verify-email/start');
      setSent(true);
      cd.start(data.resendAfter ?? 60);
    } catch (e) {
      setErr(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const confirm = async (v = code) => {
    setBusy(true);
    setErr('');
    try {
      const { data } = await http.post<{ user: CurrentUserDto }>('/auth/verify-email/confirm', { code: v });
      setUser(data.user);
    } catch (e) {
      setErr(toApiError(e).message);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="verify-gate panel">
      <MailCheck className="verify-ic" aria-hidden />
      <h1>Xác minh email để dùng Công cụ</h1>
      <p>
        Kaned sẽ gửi mã 6 chữ số tới <b>{user.email}</b>. Không thấy thư thì xem thư mục Spam hoặc Junk.
      </p>
      {!sent ? (
        <button type="button" className={cn('btn btn-primary', busy && 'is-loading')} onClick={send}>
          Gửi mã xác minh
        </button>
      ) : (
        <>
          <OtpInput value={code} onChange={setCode} onComplete={(v) => void confirm(v)} invalid={Boolean(err)} disabled={busy} />
          <div className="verify-row">
            <button type="button" className={cn('btn btn-primary', busy && 'is-loading')} disabled={code.length !== 6} onClick={() => void confirm()}>
              Xác minh
            </button>
            <ResendButton wait={cd.left} onResend={send} busy={busy} />
          </div>
        </>
      )}
      {err && <p className="verify-err" role="alert">{err}</p>}
    </section>
  );
}
