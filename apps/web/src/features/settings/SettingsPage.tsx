import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Languages, Link2, Mail, MousePointer2, Settings2, ShieldCheck, Snowflake, Sparkles } from 'lucide-react';
import { setPointerFxEnabled, usePointerFxEnabled } from '@/lib/pointerFxPref';
import { setSkyFxEnabled, setSkySnowEnabled, useSkyFxEnabled, useSkySnowEnabled } from '@/lib/skyFxPref';
import { setTranslateEnabled, useTranslateEnabled } from '@/lib/translatePref';
import {
  OAUTH_PROVIDER_LABELS,
  OAUTH_PROVIDERS,
  type AccountSecurityDto,
  type CurrentUserDto,
  type OAuthProviderId,
  type SetPasswordInput,
} from '@kaned/shared';
import { PageHead, Panel, PanelHead } from '@/components/ui/Panel';
import { Field, Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Feedback';
import { http, toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtDate } from '@/lib/format';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { ProviderMark } from '@/features/auth/ProviderButtons';
import { OAuthProblemAlert } from '@/features/auth/OAuthProblemAlert';
import { useLinkProvider, type OAuthProblem } from '@/features/auth/oauth';

const SECURITY_KEY = ['auth', 'security'] as const;

function useSecurity() {
  return useQuery({
    queryKey: SECURITY_KEY,
    queryFn: async () => (await http.get<AccountSecurityDto>('/auth/security')).data,
  });
}

/** Keeps the signed-in user (avatar menu, profile) in step after a change here. */
function useSyncUser() {
  const { setUser } = useAuth();
  return async () => {
    const { data } = await http.get<CurrentUserDto>('/auth/me');
    setUser(data);
  };
}

/* ─────────────────────────────── password ─────────────────────────────── */

function PasswordPanel({ security }: { security: AccountSecurityDto }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const syncUser = useSyncUser();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'current' | 'next' | 'confirm', string>>>({});

  const save = useMutation({
    mutationFn: async (input: SetPasswordInput) => (await http.post<AccountSecurityDto>('/auth/password', input)).data,
    onSuccess: async (data) => {
      queryClient.setQueryData(SECURITY_KEY, data);
      await syncUser();
      toast.success(
        security.hasPassword ? 'Đã đổi mật khẩu' : 'Đã đặt mật khẩu',
        security.hasPassword ? 'Các thiết bị khác đã được đăng xuất.' : 'Giờ bạn đăng nhập được bằng email và mật khẩu.',
      );
      close();
    },
    onError: (e) => {
      const err = toApiError(e);
      if (err.fields?.currentPassword) setErrors({ current: err.fields.currentPassword });
      else if (err.fields?.newPassword) setErrors({ next: err.fields.newPassword });
      else toast.error('Chưa lưu được mật khẩu', err.message);
    },
  });

  function close() {
    setOpen(false);
    setCurrent('');
    setNext('');
    setConfirm('');
    setErrors({});
  }

  const submit = () => {
    const found: typeof errors = {};
    if (security.hasPassword && !current) found.current = 'Nhập mật khẩu hiện tại.';
    if (next.length < 8) found.next = 'Mật khẩu cần ít nhất 8 ký tự.';
    else if (next === current) found.next = 'Chọn một mật khẩu khác mật khẩu hiện tại.';
    if (!found.next && confirm !== next) found.confirm = 'Hai mật khẩu chưa khớp.';
    setErrors(found);
    if (Object.keys(found).length) return;
    save.mutate({ currentPassword: security.hasPassword ? current : undefined, newPassword: next });
  };

  const others = security.identities.map((i) => OAUTH_PROVIDER_LABELS[i.provider]).join(', ');

  return (
    <Panel>
      <PanelHead
        icon={<KeyRound className="ic" />}
        title="Mật khẩu"
        description={
          security.hasPassword
            ? 'Bạn đăng nhập được bằng email và mật khẩu.'
            : `Bạn đang đăng nhập bằng ${others || 'tài khoản liên kết'}. Đặt mật khẩu để đăng nhập bằng email.`
        }
        actions={
          !open && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
              {security.hasPassword ? 'Đổi mật khẩu' : 'Đặt mật khẩu'}
            </button>
          )
        }
      />
      {open && (
        <form
          className="panel-pad stack-form st-pw"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {security.hasPassword && (
            <Field label="Mật khẩu hiện tại" required htmlFor="pw-current" error={errors.current}>
              <Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} autoFocus />
            </Field>
          )}
          <div className="form-grid">
            <Field label="Mật khẩu mới" required htmlFor="pw-new" error={errors.next} hint={errors.next ? undefined : 'Ít nhất 8 ký tự.'}>
              <Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} autoFocus={!security.hasPassword} />
            </Field>
            <Field label="Nhập lại mật khẩu mới" required htmlFor="pw-confirm" error={errors.confirm}>
              <Input id="pw-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </Field>
          </div>
          <div className="st-actions">
            <button type="button" className="btn btn-ghost" onClick={close}>
              Huỷ
            </button>
            <button type="submit" className={cn('btn btn-primary', save.isPending && 'is-loading')}>
              {security.hasPassword ? 'Đổi mật khẩu' : 'Đặt mật khẩu'}
            </button>
          </div>
        </form>
      )}
    </Panel>
  );
}

/* ─────────────────────────── linked accounts ─────────────────────────── */

function LinkedAccountsPanel({ security, problem, onDismiss }: { security: AccountSecurityDto; problem: OAuthProblem | null; onDismiss: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const syncUser = useSyncUser();
  const link = useLinkProvider();
  const [unlinking, setUnlinking] = useState<OAuthProviderId | null>(null);

  const unlink = useMutation({
    mutationFn: async (provider: OAuthProviderId) => (await http.delete<AccountSecurityDto>(`/auth/identities/${provider}`)).data,
    onSuccess: async (data, provider) => {
      queryClient.setQueryData(SECURITY_KEY, data);
      await syncUser();
      toast.success(`Đã bỏ liên kết ${OAUTH_PROVIDER_LABELS[provider]}`);
      setUnlinking(null);
    },
    onError: (e) => {
      toast.error('Chưa bỏ liên kết được', toApiError(e).message);
      setUnlinking(null);
    },
  });

  const available = new Set(security.available.map((p) => p.id));
  const linked = new Map(security.identities.map((i) => [i.provider, i]));
  // Linked providers always show, so one turned off on the server can still be removed.
  const rows = OAUTH_PROVIDERS.filter((p) => available.has(p) || linked.has(p));
  const onlyWay = (p: OAuthProviderId) => !security.hasPassword && security.identities.length === 1 && linked.has(p);

  return (
    <Panel>
      <PanelHead
        icon={<Link2 className="ic" />}
        title="Tài khoản liên kết"
        description="Đăng nhập nhanh bằng tài khoản có sẵn. Kaned chỉ nhận tên, email và ảnh đại diện."
      />
      <div className="panel-pad st-linked">
        {problem && <OAuthProblemAlert problem={problem} onDismiss={onDismiss} />}
        {rows.length === 0 ? (
          <p className="t-small st-empty">
            Máy chủ này chưa bật đăng nhập bằng Google, Microsoft, GitHub hay Facebook. Quản trị viên bật bằng cách thêm client ID và
            secret vào <code>apps/api/.env</code>.
          </p>
        ) : (
          <ul className="st-providers">
            {rows.map((p) => {
              const identity = linked.get(p);
              return (
                <li key={p}>
                  <ProviderMark provider={p} size={36} />
                  <div className="st-pv-info">
                    <b>{OAUTH_PROVIDER_LABELS[p]}</b>
                    {identity ? (
                      <span>
                        {identity.email ?? 'Đã liên kết'} · liên kết {fmtDate(identity.linkedAt)}
                        {identity.lastUsedAt ? ` · dùng gần nhất ${fmtDate(identity.lastUsedAt)}` : ''}
                      </span>
                    ) : (
                      <span>Chưa liên kết</span>
                    )}
                  </div>
                  {identity ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setUnlinking(p)}
                      disabled={onlyWay(p)}
                      title={onlyWay(p) ? 'Đây là cách đăng nhập duy nhất. Hãy đặt mật khẩu trước.' : undefined}
                    >
                      Bỏ liên kết
                    </button>
                  ) : available.has(p) ? (
                    <button
                      type="button"
                      className={cn('btn btn-secondary btn-sm', link.isPending && link.variables?.provider === p && 'is-loading')}
                      disabled={link.isPending}
                      onClick={() =>
                        link.mutate(
                          { provider: p, next: '/app/profile?tab=settings' },
                          { onError: (e) => toast.error(`Chưa liên kết được ${OAUTH_PROVIDER_LABELS[p]}`, toApiError(e).message) },
                        )
                      }
                    >
                      Liên kết
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {!security.hasPassword && security.identities.length === 1 && (
          <p className="t-small st-note">
            <ShieldCheck className="ic ic-xs" /> Đây là cách đăng nhập duy nhất của bạn nên chưa bỏ liên kết được. Đặt mật khẩu hoặc liên
            kết thêm một tài khoản khác trước.
          </p>
        )}
      </div>

      <Modal
        open={Boolean(unlinking)}
        onClose={() => !unlink.isPending && setUnlinking(null)}
        size="sm"
        title={`Bỏ liên kết ${unlinking ? OAUTH_PROVIDER_LABELS[unlinking] : ''}?`}
        description={`Bạn sẽ không đăng nhập được bằng ${unlinking ? OAUTH_PROVIDER_LABELS[unlinking] : ''} cho tới khi liên kết lại. Dữ liệu của bạn được giữ nguyên.`}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setUnlinking(null)} disabled={unlink.isPending}>
              Huỷ
            </button>
            <button
              type="button"
              className={cn('btn btn-danger', unlink.isPending && 'is-loading')}
              onClick={() => unlinking && unlink.mutate(unlinking)}
            >
              Bỏ liên kết
            </button>
          </>
        }
      />
    </Panel>
  );
}

/* ──────────────────────────────── page ──────────────────────────────── */

/* ─────────────────────────── device preferences ─────────────────────────── */

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={cn('tgl', on && 'is-on')} onClick={() => onChange(!on)}>
      <span className="tgl-track">
        <span className="tgl-knob" />
      </span>
      <span className="tgl-text">{on ? 'Bật' : 'Tắt'}</span>
    </button>
  );
}

function PrefRow({ icon, title, children, on, onChange }: { icon: React.ReactNode; title: string; children: React.ReactNode; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={cn('pref-row', on && 'is-on')}>
      <span className="pref-ic" aria-hidden>
        {icon}
      </span>
      <div className="pref-text">
        <b>{title}</b>
        <p>{children}</p>
      </div>
      <Toggle on={on} onChange={onChange} label={title} />
    </div>
  );
}

function PreferencesPanel() {
  const translate = useTranslateEnabled();
  const fx = usePointerFxEnabled();
  const skyFx = useSkyFxEnabled();
  const snow = useSkySnowEnabled();
  return (
    <Panel>
      <PanelHead icon={<Settings2 className="ic" />} title="Tuỳ chọn" description="Lưu trên thiết bị này." />
      <div className="pref-list">
        <PrefRow icon={<Languages className="ic" />} title="Dịch khi bôi đen" on={translate} onChange={setTranslateEnabled}>
          Bôi đen chữ là Kaned tự dịch sang tiếng Việt (hoặc tiếng Anh nếu đoạn đó là tiếng Việt), kèm đọc to và phiên âm.
        </PrefRow>
        <PrefRow icon={<MousePointer2 className="ic" />} title="Hiệu ứng tương tác" on={fx} onChange={setPointerFxEnabled}>
          Vòng sáng theo chuột trên máy tính; gợn sóng khi chạm và rung nhẹ khi trả lời trên điện thoại. Tự tắt khi máy giảm chuyển động và trong phòng thi.
        </PrefRow>
        <PrefRow icon={<Sparkles className="ic" />} title="Hiệu ứng bầu trời" on={skyFx} onChange={setSkyFxEnabled}>
          Cực quang, sao băng, đom đóm, bong bóng và ánh lấp lánh theo chuột ở đầu trang chủ. Tự tắt khi máy giảm chuyển động.
        </PrefRow>
        <PrefRow icon={<Snowflake className="ic" />} title="Tuyết rơi" on={snow} onChange={setSkySnowEnabled}>
          Cho tuyết rơi trên bầu trời trang chủ khi trời quang.
        </PrefRow>
      </div>
    </Panel>
  );
}

/** Sign-in and device preferences, shown as the "Cài đặt" tab of the profile. */
export function AccountSettings() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { data: security, isLoading } = useSecurity();
  const problem = (location.state as { oauthProblem?: OAuthProblem } | null)?.oauthProblem ?? null;
  if (!user) return null;
  return (
    <div className="acc">
      <div className="acc-col">
        <Panel>
          <PanelHead
            icon={<Mail className="ic" />}
            title="Email đăng nhập"
            description="Không thể thay đổi."
            actions={<span className="st-email">{user.email}</span>}
          />
        </Panel>
        {isLoading || !security ? (
          <Skeleton style={{ height: 240, borderRadius: 16 }} />
        ) : (
          <>
            <PasswordPanel security={security} />
            <LinkedAccountsPanel security={security} problem={problem} onDismiss={() => navigate(`${location.pathname}${location.search}`, { replace: true, state: null })} />
          </>
        )}
      </div>
      <div className="acc-col">
        <PreferencesPanel />
      </div>
    </div>
  );
}

/** The old address: settings now live in the profile. Keeps OAuth link results (state). */
export function SettingsPage() {
  const location = useLocation();
  return <Navigate to="/app/profile?tab=settings" replace state={location.state} />;
}
