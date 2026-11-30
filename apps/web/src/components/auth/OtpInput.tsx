import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

/** Six boxes for a six-digit code: type, paste the whole code, backspace across boxes. */
export function OtpInput({ value, onChange, onComplete, invalid, autoFocus = true, disabled }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; invalid?: boolean; autoFocus?: boolean; disabled?: boolean }) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus();
  }, [autoFocus]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? '');
  const put = (next: string) => {
    const v = next.replace(/\D/g, '').slice(0, 6);
    onChange(v);
    if (v.length === 6) onComplete?.(v);
    refs.current[Math.min(v.length, 5)]?.focus();
  };
  return (
    <div className={cn('otp', invalid && 'is-invalid')} role="group" aria-label="Mã xác minh 6 chữ số">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          disabled={disabled}
          value={d}
          aria-label={`Chữ số ${i + 1}`}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const typed = e.target.value.replace(/\D/g, '');
            if (!typed) return;
            if (typed.length > 1) put(value.slice(0, i) + typed);
            else put((value.slice(0, i) + typed + value.slice(i + 1)).slice(0, 6));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace') {
              e.preventDefault();
              if (d) onChange(value.slice(0, i) + value.slice(i + 1));
              else if (i > 0) {
                onChange(value.slice(0, i - 1) + value.slice(i));
                refs.current[i - 1]?.focus();
              }
            } else if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
            else if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus();
          }}
          onPaste={(e) => {
            e.preventDefault();
            put(e.clipboardData.getData('text'));
          }}
        />
      ))}
    </div>
  );
}

/** "Gửi lại mã" with a countdown. */
export function ResendButton({ wait, onResend, busy }: { wait: number; onResend: () => void; busy?: boolean }) {
  return (
    <button type="button" className="otp-resend" disabled={wait > 0 || busy} onClick={onResend}>
      {wait > 0 ? `Gửi lại mã sau ${wait}s` : busy ? 'Đang gửi…' : 'Gửi lại mã'}
    </button>
  );
}

/** Seconds left on a countdown that restarts with `start(n)`. */
export function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const t = window.setTimeout(() => setLeft((x) => x - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left]);
  return { left, start: setLeft };
}
