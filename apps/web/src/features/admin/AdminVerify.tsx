import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Check, CircleDashed, Copy, KeyRound, ShieldCheck } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { cn } from '@/lib/cn';
import { mmss, useCountdown } from '@/features/profile/InviteCard';
import { useApproveUser, useCreateInviteCode, useUserVerification } from './api';

const VIA: Record<string, string> = { CODE: 'Nhập mã giới thiệu', ADMIN: 'Admin duyệt tay', LEGACY: 'Tài khoản cũ (trước khi có mã)', MOVED: 'Chuyển từ tài khoản cũ của chính họ' };

/** The two verification steps of one account, with manual approval. */
export function VerificationPanel({ userId, name }: { userId: string; name: string }) {
  const toast = useToast();
  const { data: v } = useUserVerification(userId);
  const approve = useApproveUser();
  if (!v || !v.required) return null;
  const done = Boolean(v.studentVerifiedAt && v.kanedVerifiedAt);

  const step = (ok: boolean, title: string, detail: ReactNode) => (
    <li className={cn('av-step', ok && 'is-ok')}>
      {ok ? <BadgeCheck className="ic ic-sm" aria-hidden /> : <CircleDashed className="ic ic-sm" aria-hidden />}
      <div>
        <b>{title}</b>
        <span>{detail}</span>
      </div>
    </li>
  );

  return (
    <section className="adm-panel av">
      <div className="adm-panel-head">
        <div>
          <h2>Xác thực</h2>
          <p>{done ? 'Đã qua cả hai bước' : 'Chưa xong, tài khoản chưa dùng được Kaned'}</p>
        </div>
        <span className="spacer" />
        {!done && (
          <button
            type="button"
            className={cn('btn btn-primary btn-sm', approve.isPending && 'is-loading')}
            disabled={approve.isPending}
            onClick={() =>
              approve.mutateAsync(userId).then(
                () => toast.success('Đã duyệt', `${name} dùng được Kaned.`),
                (e) => toast.error('Không duyệt được', toApiError(e).message),
              )
            }
          >
            <ShieldCheck className="ic ic-sm" />
            Duyệt tay
          </button>
        )}
      </div>
      <ol className="av-steps">
        {step(
          Boolean(v.studentVerifiedAt),
          'Sinh viên',
          v.studentVerifiedAt
            ? v.record
              ? `Khớp ${v.record.studentCode} - ${v.record.fullName}, ${fmtDate(v.studentVerifiedAt)}`
              : `Admin duyệt ${fmtDate(v.studentVerifiedAt)}`
            : 'Chưa khớp danh sách sinh viên',
        )}
        {step(
          Boolean(v.kanedVerifiedAt),
          'Mã Kaned',
          v.kanedVerifiedAt ? (
            <>
              {VIA[v.via ?? ''] ?? 'Đã xác nhận'}
              {v.invitedBy && (
                <>
                  {' - '}
                  giới thiệu bởi <Link to={`/admin/users/${v.invitedBy.id}`}>{v.invitedBy.name}</Link>
                </>
              )}
            </>
          ) : (
            'Chưa nhập mã'
          ),
        )}
      </ol>
      <p className="av-foot">Đã giới thiệu {v.invited} người</p>
    </section>
  );
}

/** Admin action: a one-use, 5-minute Kaned code to give someone who has no friend on Kaned yet. */
export function InviteCodeButton() {
  const toast = useToast();
  const create = useCreateInviteCode();
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const left = useCountdown(code?.expiresAt);

  const make = () =>
    create.mutateAsync(undefined).then(setCode, (e) => toast.error('Không tạo được mã', toApiError(e).message));
  const copy = () =>
    code &&
    navigator.clipboard.writeText(code.code).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      },
      () => toast.error('Không sao chép được', 'Hãy chép mã bằng tay.'),
    );

  return (
    <>
      <button type="button" className={cn('btn btn-secondary', create.isPending && 'is-loading')} disabled={create.isPending} onClick={() => void make()}>
        <KeyRound className="ic ic-sm" />
        Tạo mã xác nhận
      </button>
      <Modal
        open={Boolean(code)}
        onClose={() => setCode(null)}
        title="Mã xác nhận Kaned"
        description="Đưa mã này cho người mới. Họ nhập ở bước cuối của trang xác thực; tài khoản sẽ ghi là do bạn giới thiệu."
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => void make()} disabled={create.isPending}>
              Tạo mã khác
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void copy()} disabled={!left}>
              {copied ? <Check className="ic ic-sm" /> : <Copy className="ic ic-sm" />}
              {copied ? 'Đã chép' : 'Sao chép'}
            </button>
          </>
        }
      >
        {code && (
          <div className={cn('av-code', !left && 'is-expired')}>
            <div className="pfi-chars" aria-label={`Mã ${code.code}`}>
              {code.code.split('').map((c, i) => (
                <span key={i}>{c}</span>
              ))}
            </div>
            <p className={cn('av-left', left <= 60 && 'is-low')}>{left ? `Hết hạn sau ${mmss(left)} - dùng được một lần` : 'Mã đã hết hạn, hãy tạo mã khác'}</p>
          </div>
        )}
      </Modal>
    </>
  );
}
