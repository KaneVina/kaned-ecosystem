import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, RefreshCw } from 'lucide-react';
import type { InviteCodeDto, MyInviteDto } from '@kaned/shared';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { http, toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';

const KEY = ['verify', 'invite'] as const;

/** Seconds left until `iso`, ticking once a second; 0 once it has passed. */
export function useCountdown(iso: string | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : 0;
}

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * The member's own Kaned code: a friend who just joined types it on /verify to finish step 2,
 * which records who brought them in. One code at a time, single use, alive for 5 minutes.
 */
export function InviteCard() {
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [copied, setCopied] = useState(false);
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: async () => (await http.get<MyInviteDto>('/auth/verify/invite')).data,
    enabled: Boolean(user?.verification.student),
  });
  const make = useMutation({
    mutationFn: async () => (await http.post<InviteCodeDto>('/auth/verify/invite')).data,
    onSuccess: (code) => qc.setQueryData<MyInviteDto>(KEY, (old) => ({ active: code, invited: old?.invited ?? 0 })),
    onError: (e) => toast.error('Chưa tạo được mã', toApiError(e).message),
  });
  const left = useCountdown(data?.active?.expiresAt);
  const live = data?.active && left > 0 ? data.active : null;

  if (!user || !user.verification.student) return null;
  const invitedBy = user.verification.invitedBy;

  const copy = async () => {
    if (!live) return;
    try {
      await navigator.clipboard.writeText(live.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Không sao chép được', 'Hãy chép mã bằng tay.');
    }
  };

  return (
    <section className="pfi" aria-labelledby="pfi-invite">
      <h2 id="pfi-invite">Mời bạn vào Kaned</h2>
      <p>Bạn của bạn nhập mã này ở bước xác thực cuối. Mỗi mã dùng một lần và hết hạn sau 5 phút.</p>
      <div className="pfi-code">
        {live ? (
          <>
            <button type="button" className="pfi-chars" onClick={() => void copy()} title="Sao chép mã" aria-label={`Mã ${live.code}, bấm để sao chép`}>
              {live.code.split('').map((c, i) => (
                <span key={i}>{c}</span>
              ))}
            </button>
            <div className="pfi-row">
              <span className={cn('pfi-timer', left <= 60 && 'is-low')} aria-live="off">
                <i style={{ width: `${(left / 300) * 100}%` }} />
                Còn {mmss(left)}
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copy()}>
                {copied ? <Check className="ic ic-sm" /> : <Copy className="ic ic-sm" />}
                {copied ? 'Đã chép' : 'Sao chép'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => make.mutate()} disabled={make.isPending} title="Tạo mã mới (mã cũ hết hiệu lực)" aria-label="Tạo mã mới">
                <RefreshCw className="ic ic-sm" />
              </button>
            </div>
          </>
        ) : (
          <button type="button" className={cn('btn btn-primary pfi-make', make.isPending && 'is-loading')} onClick={() => make.mutate()} disabled={make.isPending}>
            Tạo mã giới thiệu
          </button>
        )}
      </div>
      <span className="pfi-cut" aria-hidden />
      <div className="pfi-meta">
        <p>
          Đã giới thiệu <b>{data?.invited ?? 0}</b> người.{' '}
          {invitedBy ? (
              <>
                Bạn được <b>{invitedBy.name}</b> giới thiệu.
              </>
            ) : user.verification.via === 'ADMIN' ? (
              'Tài khoản của bạn được admin duyệt.'
            ) : user.verification.via === 'MOVED' ? (
              'Tài khoản này được chuyển từ tài khoản cũ của bạn.'
            ) : (
              'Bạn là thành viên từ trước khi có mã giới thiệu.'
            )}
        </p>
        <p>Chuyển sang tài khoản mới? Nhập mã này ở tài khoản mới để chuyển mã số sinh viên sang đó.</p>
      </div>
    </section>
  );
}
