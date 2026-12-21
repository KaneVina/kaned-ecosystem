import { useEffect, useRef } from 'react';
import { INVITE_CODE_LENGTH, normaliseInviteCode } from '@kaned/shared';
import { cn } from '@/lib/cn';

/** Five boxes for a Kaned code (letters and digits): typing moves on, Backspace goes back, a pasted code fills them all. */
export function CodeBoxes({ value, onChange, onComplete, invalid, disabled, autoFocus = true }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; invalid?: boolean; disabled?: boolean; autoFocus?: boolean }) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus();
  }, [autoFocus]);
  const put = (next: string) => {
    const v = normaliseInviteCode(next);
    onChange(v);
    if (v.length === INVITE_CODE_LENGTH) onComplete?.(v);
    refs.current[Math.min(v.length, INVITE_CODE_LENGTH - 1)]?.focus();
  };
  return (
    <div className={cn('otp code-boxes', invalid && 'is-invalid')} role="group" aria-label={`Mã Kaned, ${INVITE_CODE_LENGTH} ký tự`}>
      {Array.from({ length: INVITE_CODE_LENGTH }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={INVITE_CODE_LENGTH}
          disabled={disabled}
          value={value[i] ?? ''}
          aria-label={`Ký tự ${i + 1}`}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const typed = normaliseInviteCode(e.target.value);
            if (!typed) return;
            put(typed.length > 1 ? value.slice(0, i) + typed : (value.slice(0, i) + typed + value.slice(i + 1)).slice(0, INVITE_CODE_LENGTH));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace') {
              e.preventDefault();
              if (value[i]) onChange(value.slice(0, i) + value.slice(i + 1));
              else if (i > 0) {
                onChange(value.slice(0, i - 1) + value.slice(i));
                refs.current[i - 1]?.focus();
              }
            } else if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
            else if (e.key === 'ArrowRight' && i < INVITE_CODE_LENGTH - 1) refs.current[i + 1]?.focus();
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
