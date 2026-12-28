import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  BookOpen,
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Ban,
} from 'lucide-react';
import {
  API_DATASETS,
  API_DATASET_BY_ID,
  API_EXPIRY_CHOICES,
  API_KEYS_PER_USER,
  API_LOG_DAYS,
  API_PAGE_DEFAULT,
  API_PAGE_MAX,
  API_RATE_PER_MINUTE,
  type ApiDatasetId,
  type ApiKeyDatasets,
  type ApiKeyDto,
  type ApiKeySecretDto,
} from '@kaned/shared';
import { PageHead } from '@/components/ui/Panel';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Picker } from '@/components/ui/Picker';
import { Dropdown, MenuButton } from '@/components/ui/Dropdown';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { useUniversities } from '@/features/catalog/queries';
import { toApiError } from '@/lib/api';
import { fmtRelative } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useAllApiKeys, useApiKeyLog, useCreateApiKey, useDeleteApiKey, useMyApiKeys, useRevokeApiKey, useRotateApiKey, useUpdateApiKey } from './api';
import './apiTool.css';

const BASE = () => `${window.location.origin}/api/v1`;
const STATUS: Record<ApiKeyDto['status'], { label: string; tone: string }> = {
  active: { label: 'Đang dùng', tone: 'green' },
  expired: { label: 'Hết hạn', tone: 'amber' },
  revoked: { label: 'Đã thu hồi', tone: 'gray' },
};
const EXPIRY_LABEL: Record<number, string> = { 0: 'Không hết hạn', 30: '30 ngày', 90: '90 ngày', 180: '6 tháng', 365: '1 năm' };
const dateVi = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers and insecure pages: a hidden field and execCommand.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const done = document.execCommand('copy');
    area.remove();
    return done;
  }
}

function CopyField({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <div className={cn('ak-copy', secret && 'is-secret')}>
      <span className="ak-copy-l">{label}</span>
      <code className="ak-copy-v">{value}</code>
      <button
        type="button"
        className="btn btn-secondary btn-sm ak-copy-b"
        onClick={async () => {
          if (await copyText(value)) {
            setDone(true);
            window.setTimeout(() => setDone(false), 1600);
          }
        }}
        aria-label={`Sao chép ${label}`}
      >
        {done ? <Check className="ic ic-sm" /> : <Copy className="ic ic-sm" />}
        {done ? 'Đã chép' : 'Chép'}
      </button>
    </div>
  );
}

function CheckBox({ checked, onChange, children, disabled, indeterminate }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean; indeterminate?: boolean }) {
  return (
    <label className={cn('check ak-check', disabled && 'is-disabled')}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} ref={(el) => el && (el.indeterminate = Boolean(indeterminate && !checked))} />
      <span className="box">
        <svg viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d={indeterminate && !checked ? 'M6 12h12' : 'M20 6 9 17l-5-5'} />
        </svg>
      </span>
      <span className="check-l">{children}</span>
    </label>
  );
}

/* ── Create / edit ── */

type FormState = { name: string; datasets: Record<string, string[]>; universityIds: string[]; ips: string; expiresInDays: number };

function KeyForm({ open, onClose, editing, onCreated }: { open: boolean; onClose: () => void; editing: ApiKeyDto | null; onCreated: (r: ApiKeySecretDto) => void }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const toast = useToast();
  const schools = useUniversities();
  const create = useCreateApiKey();
  const update = useUpdateApiKey();
  const [state, setState] = useState<FormState>(() => initial(editing));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [lastFor, setLastFor] = useState<string | null | undefined>(undefined);
  // A fresh form each time the dialog opens for another key (or for a new one).
  const forKey = open ? (editing?.id ?? null) : undefined;
  if (forKey !== lastFor) {
    setLastFor(forKey);
    if (open) {
      setState(initial(editing));
      setErrors({});
    }
  }

  const busy = create.isPending || update.isPending;
  const chosen = Object.values(state.datasets).filter((f) => f.length).length;

  const setFields = (id: ApiDatasetId, fields: string[]) => setState((s) => ({ ...s, datasets: { ...s.datasets, [id]: fields } }));

  const submit = async () => {
    const datasets: ApiKeyDatasets = {};
    for (const [id, fields] of Object.entries(state.datasets)) if (fields.length) datasets[id as ApiDatasetId] = fields;
    const allowedIps = state.ips.split(/[\s,]+/).map((v) => v.trim()).filter(Boolean);
    const local: Record<string, string> = {};
    if (state.name.trim().length < 2) local.name = 'Đặt tên để nhớ khoá này dùng cho đâu.';
    if (!Object.keys(datasets).length) local.datasets = 'Chọn ít nhất một loại dữ liệu và một trường.';
    setErrors(local);
    if (Object.keys(local).length) return;
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, input: { name: state.name.trim(), datasets, universityIds: state.universityIds, allowedIps } });
        toast.success('Đã lưu khoá', 'Thay đổi có hiệu lực trong vòng 30 giây.');
        onClose();
      } else {
        const r = await create.mutateAsync({ name: state.name.trim(), datasets, universityIds: state.universityIds, allowedIps, expiresInDays: state.expiresInDays });
        onCreated(r);
      }
    } catch (e) {
      const err = toApiError(e);
      const fields = err.fields ?? {};
      setErrors({ ...fields, ...(fields.allowedIps ? { ips: fields.allowedIps } : {}), form: Object.keys(fields).length ? '' : err.message });
      if (!Object.keys(fields).length) toast.error('Chưa lưu được khoá', err.message);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      size="md"
      className="ak-form"
      title={editing ? 'Sửa khoá' : 'Tạo khoá API'}
      description={editing ? 'Client ID và secret giữ nguyên.' : 'Chọn dữ liệu và các trường khoá này được đọc. Secret hiện một lần sau khi tạo.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Huỷ
          </Button>
          <Button onClick={() => void submit()} loading={busy} icon={editing ? <Check className="ic ic-sm" /> : <KeyRound className="ic ic-sm" />}>
            {editing ? 'Lưu thay đổi' : 'Tạo khoá'}
          </Button>
        </>
      }
    >
      <div className="ak-form-body">
        <Field label="Tên khoá" htmlFor="ak-name" required error={errors.name} hint="Ví dụ: Web phòng đào tạo, App điểm danh">
          <input id="ak-name" className="input" value={state.name} maxLength={80} onChange={(e) => setState((s) => ({ ...s, name: e.target.value }))} placeholder="Khoá này dùng cho đâu?" autoComplete="off" />
        </Field>

        <div className={cn('field', errors.datasets && 'invalid')}>
          <span className="label">
            Dữ liệu và trường trả về <span className="req">*</span>
            <span className="opt">· {chosen ? `${chosen} loại` : 'chưa chọn'}</span>
          </span>
          <div className="ak-ds-list">
            {API_DATASETS.map((ds) => {
              const locked = ds.adminOnly && !isAdmin;
              const fields = state.datasets[ds.id] ?? [];
              const all = fields.length === ds.fields.length;
              return (
                <section key={ds.id} className={cn('ak-ds', fields.length > 0 && 'is-on', locked && 'is-locked')}>
                  <div className="ak-ds-head">
                    <CheckBox checked={all} indeterminate={fields.length > 0} disabled={locked} onChange={(v) => setFields(ds.id, v ? ds.fields.map((f) => f.key) : [])}>
                      <b>{ds.label}</b>
                    </CheckBox>
                    {ds.adminOnly && (
                      <span className={cn('ak-tag', locked ? 'is-lock' : 'is-personal')}>
                        {locked ? <Lock className="ic ic-xs" aria-hidden /> : <ShieldAlert className="ic ic-xs" aria-hidden />}
                        {locked ? 'Chỉ admin' : 'Dữ liệu cá nhân'}
                      </span>
                    )}
                  </div>
                  <p className="ak-ds-desc">{locked ? `${ds.description} Chỉ khoá do admin tạo mới đọc được.` : ds.description}</p>
                  {!locked && fields.length > 0 && (
                    <div className="ak-fields" role="group" aria-label={`Trường của ${ds.label}`}>
                      {ds.fields.map((f) => (
                        <CheckBox key={f.key} checked={fields.includes(f.key)} onChange={(v) => setFields(ds.id, v ? [...fields, f.key] : fields.filter((x) => x !== f.key))}>
                          {f.label}
                          <code>{f.key}</code>
                        </CheckBox>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
          <p className="error-text" role={errors.datasets ? 'alert' : undefined}>
            {errors.datasets}
          </p>
        </div>

        <div className="field">
          <span className="label">
            Giới hạn theo trường học <span className="opt">· không chọn = mọi trường học</span>
          </span>
          <div className="ak-schools">
            {(schools.data ?? []).map((u) => {
              const on = state.universityIds.includes(u.id);
              return (
                <button
                  key={u.id}
                  type="button"
                  className={cn('ak-chip', on && 'is-on')}
                  aria-pressed={on}
                  onClick={() => setState((s) => ({ ...s, universityIds: on ? s.universityIds.filter((x) => x !== u.id) : [...s.universityIds, u.id] }))}
                >
                  {on && <Check className="ic ic-xs" aria-hidden />}
                  {u.code}
                </button>
              );
            })}
          </div>
        </div>

        <Field label="Chỉ cho gọi từ IP" htmlFor="ak-ips" error={errors.ips || errors.allowedIps} hint="Mỗi dòng một IP hoặc dải CIDR (ví dụ 203.0.113.10, 10.0.0.0/24). Để trống = mọi nơi.">
          <textarea id="ak-ips" className="textarea ak-ips" rows={2} value={state.ips} onChange={(e) => setState((s) => ({ ...s, ips: e.target.value }))} placeholder="203.0.113.10" spellCheck={false} />
        </Field>

        {!editing && (
          <Field label="Thời hạn" htmlFor="ak-exp">
            <Picker id="ak-exp" className="select" value={String(state.expiresInDays)} onChange={(e) => setState((s) => ({ ...s, expiresInDays: Number(e.target.value) }))}>
              {API_EXPIRY_CHOICES.map((d) => (
                <option key={d} value={d}>
                  {EXPIRY_LABEL[d]}
                </option>
              ))}
            </Picker>
          </Field>
        )}
        {errors.form && <p className="ak-form-err" role="alert">{errors.form}</p>}
      </div>
    </Modal>
  );
}

function initial(k: ApiKeyDto | null): FormState {
  return {
    name: k?.name ?? '',
    datasets: Object.fromEntries(Object.entries(k?.datasets ?? {}).map(([id, f]) => [id, [...(f ?? [])]])),
    universityIds: k?.universities.map((u) => u.id) ?? [],
    ips: k?.allowedIps.join('\n') ?? '',
    expiresInDays: 0,
  };
}

/* ── The secret, once ── */

function SecretOnce({ result, onClose, rotated }: { result: ApiKeySecretDto | null; onClose: () => void; rotated: boolean }) {
  const toast = useToast();
  const [saved, setSaved] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  if ((result?.secret ?? null) !== lastId) {
    setLastId(result?.secret ?? null);
    setSaved(false);
  }
  const env = result ? `KANED_API_URL=${BASE()}\nKANED_CLIENT_ID=${result.clientId}\nKANED_SECRET_KEY=${result.secret}\n` : '';
  const close = () => {
    if (!saved) return toast.info('Lưu secret trước đã', 'Đánh dấu “Tôi đã lưu secret” rồi mới đóng: đóng rồi sẽ không xem lại được.');
    onClose();
  };
  const download = () => {
    const blob = new Blob([env], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `kaned-api-${result!.key.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'key'}.env`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <Modal
      open={Boolean(result)}
      onClose={close}
      size="md"
      className="ak-secret"
      title={rotated ? 'Secret mới đã sẵn sàng' : 'Khoá đã sẵn sàng'}
      description={result ? `“${result.key.name}”${rotated ? ': secret cũ đã ngừng hoạt động.' : ''}` : undefined}
      footer={
        <Button onClick={close} disabled={!saved} icon={<Check className="ic ic-sm" />}>
          Xong
        </Button>
      }
    >
      {result && (
        <div className="ak-secret-body">
          <div className="ak-warn" role="note">
            <ShieldAlert className="ic" aria-hidden />
            <p>
              <b>Secret chỉ hiện một lần.</b> Kaned chỉ giữ bản băm của nó, nên không ai xem lại được, kể cả admin. Mất secret thì tạo secret mới.
            </p>
          </div>
          <CopyField label="Client ID" value={result.clientId} />
          <CopyField label="Secret" value={result.secret} secret />
          <div className="ak-secret-acts">
            <Button
              variant="secondary"
              size="sm"
              icon={<Copy className="ic ic-sm" />}
              onClick={async () => (await copyText(env)) && toast.success('Đã chép dạng .env', 'KANED_API_URL, KANED_CLIENT_ID và KANED_SECRET_KEY.')}
            >
              Chép dạng .env
            </Button>
            <Button variant="secondary" size="sm" icon={<Download className="ic ic-sm" />} onClick={download}>
              Tải tệp .env
            </Button>
          </div>
          <p className="ak-secret-tip">Đặt secret ở máy chủ của bạn (biến môi trường), không đưa vào mã chạy trên trình duyệt hay app phát hành.</p>
          <CheckBox checked={saved} onChange={setSaved}>
            Tôi đã lưu secret ở nơi an toàn
          </CheckBox>
        </div>
      )}
    </Modal>
  );
}

/* ── Call log ── */

function KeyLog({ keyDto, onClose }: { keyDto: ApiKeyDto | null; onClose: () => void }) {
  const q = useApiKeyLog(keyDto?.id ?? null);
  return (
    <Modal open={Boolean(keyDto)} onClose={onClose} size="md" className="ak-log" title="Nhật ký gọi API" description={keyDto ? `“${keyDto.name}”, lưu ${API_LOG_DAYS} ngày gần nhất.` : undefined}>
      {q.isLoading ? (
        <Skeleton className="ak-log-skel" />
      ) : q.data ? (
        <>
          <div className="ak-log-stats">
            <div>
              <b>{q.data.total.toLocaleString('vi-VN')}</b>
              <span>lượt gọi từ trước tới nay</span>
            </div>
            <div>
              <b>{q.data.last30Days.toLocaleString('vi-VN')}</b>
              <span>trong 30 ngày</span>
            </div>
          </div>
          {q.data.items.length ? (
            <ul className="ak-log-list">
              {q.data.items.map((r) => (
                <li key={r.id}>
                  <span className={cn('ak-code', r.status < 300 ? 'is-ok' : r.status < 500 ? 'is-warn' : 'is-bad')}>{r.status}</span>
                  <span className="ak-log-main">
                    <code>
                      {r.method} {r.path.replace(/^\/api\/v1/, '') || '/'}
                    </code>
                    <small>
                      {fmtRelative(r.at)} · {r.ip ?? 'không rõ IP'} · {r.ms} ms{r.rows !== null ? ` · ${r.rows} dòng` : ''}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ak-empty-log">Chưa có lượt gọi nào.</p>
          )}
        </>
      ) : (
        <p className="ak-empty-log">Không tải được nhật ký.</p>
      )}
    </Modal>
  );
}

/* ── One key ── */

type Confirm = { kind: 'revoke' | 'rotate' | 'delete'; key: ApiKeyDto };

function KeyCard({ k, showOwner, onEdit, onLog, onConfirm }: { k: ApiKeyDto; showOwner: boolean; onEdit?: () => void; onLog: () => void; onConfirm: (c: Confirm) => void }) {
  const { user } = useAuth();
  const mine = k.owner.id === user?.id;
  const st = STATUS[k.status];
  const sets = (Object.keys(k.datasets) as ApiDatasetId[]).filter((id) => k.datasets[id]?.length);
  return (
    <article className={cn('ak-card', `is-${k.status}`)}>
      <header className="ak-card-head">
        <span className="ak-card-ic" aria-hidden>
          <KeyRound className="ic" />
        </span>
        <div className="ak-card-title">
          <h3>{k.name}</h3>
          <p>
            <span className={cn('badge', `badge-${st.tone}`)}>{st.label}</span>
            {showOwner && <span className="ak-owner">{k.owner.name}{k.owner.isAdmin ? ' · admin' : ''}</span>}
          </p>
        </div>
        <Dropdown
          className="ak-menu"
          portal
          trigger={(props) => (
            <button type="button" className="icon-btn" aria-label={`Thao tác với khoá ${k.name}`} {...props}>
              <MoreHorizontal className="ic" />
            </button>
          )}
        >
          <MenuButton onClick={onLog} icon={<Activity className="ic ic-sm" />}>
            Nhật ký gọi
          </MenuButton>
          {mine && k.status !== 'revoked' && onEdit && (
            <MenuButton onClick={onEdit} icon={<Pencil className="ic ic-sm" />}>
              Sửa dữ liệu và giới hạn
            </MenuButton>
          )}
          {mine && k.status !== 'revoked' && (
            <MenuButton onClick={() => onConfirm({ kind: 'rotate', key: k })} icon={<RefreshCw className="ic ic-sm" />}>
              Tạo secret mới
            </MenuButton>
          )}
          {k.status !== 'revoked' && (
            <MenuButton danger onClick={() => onConfirm({ kind: 'revoke', key: k })} icon={<Ban className="ic ic-sm" />}>
              Thu hồi khoá
            </MenuButton>
          )}
          {k.status === 'revoked' && (mine || user?.role === 'ADMIN') && (
            <MenuButton danger onClick={() => onConfirm({ kind: 'delete', key: k })} icon={<Trash2 className="ic ic-sm" />}>
              Xoá khỏi danh sách
            </MenuButton>
          )}
        </Dropdown>
      </header>

      <dl className="ak-card-ids">
        <div>
          <dt>Client ID</dt>
          <dd>
            <code>{k.clientId}</code>
          </dd>
        </div>
        <div>
          <dt>Secret</dt>
          <dd>
            <code>kds_••••{k.secretLast4}</code>
          </dd>
        </div>
      </dl>

      <div className="ak-sets">
        {sets.map((id) => (
          <span key={id} className={cn('ak-set', k.inactiveDatasets.includes(id) && 'is-off')} title={k.inactiveDatasets.includes(id) ? 'Không còn đọc được: người tạo không còn là admin' : (k.datasets[id] ?? []).join(', ')}>
            {API_DATASET_BY_ID[id].adminOnly && <ShieldCheck className="ic ic-xs" aria-hidden />}
            {API_DATASET_BY_ID[id].label}
            <em>{k.datasets[id]!.length} trường</em>
          </span>
        ))}
      </div>

      <p className="ak-meta">
        {k.universities.length ? `Trường học: ${k.universities.map((u) => u.code).join(', ')}` : 'Mọi trường học'}
        {' · '}
        {k.allowedIps.length ? `${k.allowedIps.length} IP được phép` : 'Mọi IP'}
        {' · '}
        {k.status === 'revoked' && k.revokedAt ? `Thu hồi ${dateVi(k.revokedAt)}` : k.expiresAt ? `${k.status === 'expired' ? 'Hết hạn' : 'Dùng đến'} ${dateVi(k.expiresAt)}` : 'Không hết hạn'}
      </p>
      <p className="ak-meta">
        {k.lastUsedAt ? `Gọi gần nhất ${fmtRelative(k.lastUsedAt)}${k.lastUsedIp ? ` từ ${k.lastUsedIp}` : ''} · ${k.useCount.toLocaleString('vi-VN')} lượt` : 'Chưa gọi lần nào'} · Tạo {dateVi(k.createdAt)}
      </p>
    </article>
  );
}

/* ── Docs ── */

function Code({ children }: { children: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="ak-pre">
      <pre>
        <code>{children}</code>
      </pre>
      <button
        type="button"
        className="ak-pre-copy"
        onClick={async () => {
          if (await copyText(children)) {
            setDone(true);
            window.setTimeout(() => setDone(false), 1500);
          }
        }}
        aria-label="Sao chép đoạn mã"
      >
        {done ? <Check className="ic ic-xs" /> : <Copy className="ic ic-xs" />}
      </button>
    </div>
  );
}

const ENDPOINTS: Array<{ path: string; dataset: ApiDatasetId | 'me'; desc: string }> = [
  { path: '/me', dataset: 'me', desc: 'Thông tin khoá: dữ liệu, trường được đọc, thời hạn.' },
  { path: '/universities', dataset: 'universities', desc: 'Danh sách trường.' },
  { path: '/universities/{id}', dataset: 'universities', desc: 'Một trường.' },
  { path: '/majors', dataset: 'majors', desc: 'Danh sách ngành.' },
  { path: '/majors/{id}', dataset: 'majors', desc: 'Một ngành.' },
  { path: '/majors/{id}/subjects', dataset: 'majors', desc: 'Chương trình đào tạo của ngành, theo kỳ (cần cả Môn học).' },
  { path: '/subjects', dataset: 'subjects', desc: 'Danh sách môn học.' },
  { path: '/subjects/{id}', dataset: 'subjects', desc: 'Một môn học.' },
  { path: '/students', dataset: 'students', desc: 'Danh sách sinh viên (không có sinh viên trong blacklist).' },
  { path: '/students/{id}', dataset: 'students', desc: 'Một sinh viên.' },
  { path: '/lecturers', dataset: 'lecturers', desc: 'Danh bạ giảng viên và cán bộ.' },
  { path: '/lecturers/{id}', dataset: 'lecturers', desc: 'Một giảng viên / cán bộ.' },
];

const ERRORS: Array<[number, string, string]> = [
  [400, 'VALIDATION_ERROR · FIELD_NOT_ALLOWED', 'Tham số sai, hoặc fields có trường khoá không được đọc.'],
  [401, 'API_KEY_MISSING · API_KEY_INVALID', 'Thiếu khoá, hoặc Client ID / secret không đúng.'],
  [401, 'API_KEY_REVOKED · API_KEY_EXPIRED', 'Khoá đã thu hồi hoặc đã hết hạn.'],
  [403, 'DATASET_NOT_ALLOWED', 'Khoá không được đọc loại dữ liệu này.'],
  [403, 'IP_NOT_ALLOWED', 'Gọi từ IP không nằm trong danh sách của khoá.'],
  [404, 'NOT_FOUND', 'Không có bản ghi, hoặc bản ghi thuộc trường học ngoài phạm vi của khoá.'],
  [405, 'READ_ONLY', 'API chỉ đọc: chỉ có GET.'],
  [429, 'RATE_LIMITED', `Quá ${API_RATE_PER_MINUTE} lần mỗi phút; đọc header Retry-After.`],
];

function Docs() {
  const base = BASE();
  const curl = `curl "${base}/subjects?universityCode=FPTU&pageSize=20" \\\n  -H "X-Client-Id: kd_xxxxxxxxxxxxxxxxxxxx" \\\n  -H "X-Secret-Key: kds_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"`;
  const node = `// Node.js 18+ (chạy ở máy chủ của bạn)
const res = await fetch(\`\${process.env.KANED_API_URL}/students?fields=fullName,studentCode,email&page=1\`, {
  headers: {
    'X-Client-Id': process.env.KANED_CLIENT_ID,
    'X-Secret-Key': process.env.KANED_SECRET_KEY,
  },
});
if (!res.ok) throw new Error((await res.json()).error.message);
const { data, meta } = await res.json(); // meta.hasMore → gọi tiếp page + 1`;
  const php = `<?php
$ch = curl_init(getenv('KANED_API_URL') . '/subjects?pageSize=50');
curl_setopt_array($ch, [
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => [
    'X-Client-Id: ' . getenv('KANED_CLIENT_ID'),
    'X-Secret-Key: ' . getenv('KANED_SECRET_KEY'),
  ],
]);
$body = json_decode(curl_exec($ch), true);`;
  const python = `import os, requests

r = requests.get(
    f"{os.environ['KANED_API_URL']}/students",
    params={"universityCode": "FPTU", "updatedSince": "2026-01-01T00:00:00Z", "sort": "updated"},
    headers={"X-Client-Id": os.environ["KANED_CLIENT_ID"], "X-Secret-Key": os.environ["KANED_SECRET_KEY"]},
    timeout=20,
)
r.raise_for_status()
rows = r.json()["data"]`;
  const sample = `{
  "data": [
    { "id": "6f1c…", "code": "PRF192", "nameVi": "Cơ sở lập trình", "credits": 3 }
  ],
  "meta": { "page": 1, "pageSize": 20, "total": 136, "totalPages": 7, "hasMore": true,
            "fields": ["id", "code", "nameVi", "credits"] }
}`;
  return (
    <div className="ak-docs">
      <section className="ak-doc-sec">
        <h2>Bắt đầu</h2>
        <ol className="ak-steps">
          <li>Tạo khoá ở thẻ “Khoá của tôi”, chọn dữ liệu và các trường muốn nhận.</li>
          <li>Lưu Client ID và secret (secret chỉ hiện một lần) vào biến môi trường ở máy chủ của bạn.</li>
          <li>
            Gọi <code>GET</code> tới địa chỉ gốc, kèm hai header <code>X-Client-Id</code> và <code>X-Secret-Key</code>.
          </li>
        </ol>
        <CopyField label="Địa chỉ gốc" value={base} />
        <Code>{curl}</Code>
      </section>

      <section className="ak-doc-sec">
        <h2>Chỉ đọc, dữ liệu gốc an toàn</h2>
        <p>
          Kaned API chỉ có <code>GET</code>. Mọi truy vấn chạy trong giao dịch chỉ đọc của cơ sở dữ liệu, nên không lệnh nào qua API có thể thêm, sửa hay xoá dữ liệu trên
          Kaned. Dữ liệu bạn nhận là bản sao của bạn: sửa hay xoá bên hệ thống của bạn không ảnh hưởng gì tới Kaned.
        </p>
        <p>
          Gọi API từ máy chủ, không gọi từ trình duyệt hay app phát hành (secret sẽ lộ). API không trả lời CORS cho trang web khác vì lý do này.
        </p>
      </section>

      <section className="ak-doc-sec">
        <h2>Các đường dẫn</h2>
        <ul className="ak-ep-list">
          {ENDPOINTS.map((e) => (
            <li key={e.path}>
              <code className="ak-ep">
                <span>GET</span>
                {e.path}
              </code>
              <span className="ak-ep-desc">
                {e.desc}
                {e.dataset !== 'me' && API_DATASET_BY_ID[e.dataset].adminOnly && <em className="ak-tag is-personal">Khoá của admin</em>}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="ak-doc-sec">
        <h2>Tham số của danh sách</h2>
        <dl className="ak-params">
          <div><dt><code>page</code></dt><dd>Trang, từ 1.</dd></div>
          <div><dt><code>pageSize</code></dt><dd>Số dòng mỗi trang, mặc định {API_PAGE_DEFAULT}, tối đa {API_PAGE_MAX}.</dd></div>
          <div><dt><code>fields</code></dt><dd>Chỉ lấy các trường này, cách nhau dấu phẩy (trong số trường khoá được đọc). <code>id</code> luôn có.</dd></div>
          <div><dt><code>q</code></dt><dd>Tìm theo tên, mã (không dấu cũng được với sinh viên, giảng viên).</dd></div>
          <div><dt><code>universityCode</code></dt><dd>Chỉ một trường, ví dụ FPTU.</dd></div>
          <div><dt><code>updatedSince</code></dt><dd>Chỉ bản ghi sửa từ thời điểm này (ISO 8601), để đồng bộ phần thay đổi.</dd></div>
          <div><dt><code>sort</code></dt><dd><code>name</code> (mặc định) hoặc <code>updated</code> (cũ tới mới, hợp để đồng bộ).</dd></div>
        </dl>
        <Code>{sample}</Code>
      </section>

      <section className="ak-doc-sec">
        <h2>Các trường của từng loại dữ liệu</h2>
        {API_DATASETS.map((ds) => (
          <details key={ds.id} className="ak-fieldset">
            <summary>
              <b>{ds.label}</b>
              <code>/{ds.id}</code>
              {ds.adminOnly && <em className="ak-tag is-personal">Dữ liệu cá nhân · khoá của admin</em>}
            </summary>
            <p>{ds.description}</p>
            <table className="ak-table">
              <tbody>
                <tr>
                  <td><code>id</code></td>
                  <td>Mã định danh (luôn có)</td>
                </tr>
                {ds.fields.map((f) => (
                  <tr key={f.key}>
                    <td><code>{f.key}</code></td>
                    <td>{f.label}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {ds.filters.length > 0 && (
              <p className="ak-filters">
                Lọc thêm: {ds.filters.map((f, i) => (
                  <span key={f.key}>
                    {i > 0 && ', '}
                    <code>{f.key}</code> ({f.label})
                  </span>
                ))}
              </p>
            )}
          </details>
        ))}
      </section>

      <section className="ak-doc-sec">
        <h2>Ví dụ</h2>
        <Code>{node}</Code>
        <Code>{python}</Code>
        <Code>{php}</Code>
      </section>

      <section className="ak-doc-sec">
        <h2>Lỗi và giới hạn</h2>
        <p>
          Lỗi trả về dạng <code>{'{ "error": { "code", "message" } }'}</code>. Mỗi khoá gọi tối đa {API_RATE_PER_MINUTE} lần mỗi phút; mỗi lượt gọi được ghi vào nhật ký của khoá
          và giữ {API_LOG_DAYS} ngày.
        </p>
        <ul className="ak-err-list">
          {ERRORS.map(([status, code, text]) => (
            <li key={code}>
              <span className={cn('ak-code', status < 500 && status >= 400 ? 'is-warn' : 'is-ok')}>{status}</span>
              <span>
                <code>{code}</code>
                <small>{text}</small>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/* ── Page ── */

type Tab = 'keys' | 'docs' | 'all';

/** Kaned API: keys for other sites and apps to read Kaned's data, the docs, and (admins) every key on Kaned. */
export default function ApiToolPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'docs' ? 'docs' : params.get('tab') === 'all' && isAdmin ? 'all' : 'keys';
  const mine = useMyApiKeys();
  const all = useAllApiKeys(isAdmin && tab === 'all');
  const rotate = useRotateApiKey();
  const revoke = useRevokeApiKey();
  const remove = useDeleteApiKey();

  const [form, setForm] = useState<{ open: boolean; editing: ApiKeyDto | null }>({ open: false, editing: null });
  const [secret, setSecret] = useState<{ result: ApiKeySecretDto; rotated: boolean } | null>(null);
  const [logFor, setLogFor] = useState<ApiKeyDto | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const active = useMemo(() => (mine.data ?? []).filter((k) => k.status !== 'revoked').length, [mine.data]);
  const list = tab === 'all' ? all : mine;

  const runConfirm = async () => {
    if (!confirm) return;
    const { kind, key } = confirm;
    try {
      if (kind === 'rotate') {
        const r = await rotate.mutateAsync(key.id);
        setConfirm(null);
        setSecret({ result: r, rotated: true });
      } else if (kind === 'revoke') {
        await revoke.mutateAsync(key.id);
        setConfirm(null);
        toast.success('Đã thu hồi khoá', `“${key.name}” không gọi được API nữa.`);
      } else {
        await remove.mutateAsync(key.id);
        setConfirm(null);
        toast.success('Đã xoá khoá', 'Khoá và nhật ký của nó đã bị xoá.');
      }
    } catch (e) {
      toast.error('Chưa thực hiện được', toApiError(e).message);
    }
  };

  const confirmText: Record<Confirm['kind'], { title: string; body: string; action: string; danger: boolean }> = {
    rotate: { title: 'Tạo secret mới?', body: 'Secret hiện tại ngừng hoạt động ngay. Nơi đang dùng khoá này cần cập nhật secret mới. Client ID giữ nguyên.', action: 'Tạo secret mới', danger: false },
    revoke: { title: 'Thu hồi khoá?', body: 'Mọi lượt gọi bằng khoá này bị từ chối ngay, không khôi phục được. Nhật ký vẫn được giữ.', action: 'Thu hồi', danger: true },
    delete: { title: 'Xoá khoá?', body: 'Khoá và nhật ký gọi của nó bị xoá hẳn khỏi danh sách.', action: 'Xoá', danger: true },
  };

  const setTab = (t: Tab) => setParams(t === 'keys' ? {} : { tab: t }, { replace: true });
  const canCreate = active < API_KEYS_PER_USER;

  return (
    <div className="ak-page">
      <PageHead
        crumbs={[{ label: 'Công cụ' }, { label: 'Kaned API' }]}
        title="Kaned API"
        description="Tạo khoá để web hoặc ứng dụng khác đọc dữ liệu Kaned: môn học, ngành, trường… Chỉ đọc: không thao tác nào qua API làm thay đổi dữ liệu trên Kaned."
        actions={
          tab !== 'docs' && (
            <Button icon={<Plus className="ic ic-sm" />} onClick={() => setForm({ open: true, editing: null })} disabled={!canCreate} title={canCreate ? undefined : `Tối đa ${API_KEYS_PER_USER} khoá đang dùng`}>
              Tạo khoá
            </Button>
          )
        }
      >
        <div className="tabs ak-tabs" role="tablist" aria-label="Kaned API">
          <button type="button" role="tab" aria-selected={tab === 'keys'} onClick={() => setTab('keys')}>
            <KeyRound className="ic ic-sm" />
            Khoá của tôi
            {mine.data && <span className="count">{mine.data.length}</span>}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'docs'} onClick={() => setTab('docs')}>
            <BookOpen className="ic ic-sm" />
            Tài liệu API
          </button>
          {isAdmin && (
            <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>
              <ShieldCheck className="ic ic-sm" />
              Tất cả khoá
            </button>
          )}
        </div>
      </PageHead>

      <div className="container ak-body">
        {tab === 'docs' ? (
          <Docs />
        ) : list.isLoading ? (
          <div className="ak-grid">
            <Skeleton className="ak-card-skel" />
            <Skeleton className="ak-card-skel" />
          </div>
        ) : !list.data?.length ? (
          <EmptyState
            title={tab === 'all' ? 'Chưa ai tạo khoá' : 'Bạn chưa có khoá nào'}
            description={
              tab === 'all'
                ? 'Khoá mọi người tạo sẽ hiện ở đây để admin xem nhật ký và thu hồi khi cần.'
                : isAdmin
                  ? 'Tạo một khoá, chọn dữ liệu (kể cả sinh viên, giảng viên) và các trường trả về, rồi gắn Client ID và secret vào hệ thống của bạn.'
                  : 'Tạo một khoá, chọn dữ liệu và các trường trả về, rồi gắn Client ID và secret vào hệ thống của bạn. Dữ liệu sinh viên và giảng viên chỉ khoá của admin mới đọc được.'
            }
            action={
              tab !== 'all' && (
                <div className="ak-empty-acts">
                  <Button icon={<Plus className="ic ic-sm" />} onClick={() => setForm({ open: true, editing: null })}>
                    Tạo khoá đầu tiên
                  </Button>
                  <Button variant="secondary" icon={<BookOpen className="ic ic-sm" />} onClick={() => setTab('docs')}>
                    Đọc tài liệu
                  </Button>
                </div>
              )
            }
          />
        ) : (
          <>
            {tab === 'keys' && (
              <p className="ak-note">
                {active}/{API_KEYS_PER_USER} khoá đang dùng · mỗi khoá {API_RATE_PER_MINUTE} lượt gọi mỗi phút
              </p>
            )}
            <div className="ak-grid">
              {list.data.map((k) => (
                <KeyCard
                  key={k.id}
                  k={k}
                  showOwner={tab === 'all'}
                  onEdit={() => setForm({ open: true, editing: k })}
                  onLog={() => setLogFor(k)}
                  onConfirm={setConfirm}
                />
              ))}
            </div>
          </>
        )}
      </div>

      <KeyForm
        open={form.open}
        editing={form.editing}
        onClose={() => setForm({ open: false, editing: null })}
        onCreated={(r) => {
          setForm({ open: false, editing: null });
          setSecret({ result: r, rotated: false });
        }}
      />
      <SecretOnce result={secret?.result ?? null} rotated={Boolean(secret?.rotated)} onClose={() => setSecret(null)} />
      <KeyLog keyDto={logFor} onClose={() => setLogFor(null)} />
      <Modal
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        size="sm"
        title={confirm ? confirmText[confirm.kind].title : ''}
        description={confirm ? `“${confirm.key.name}”: ${confirmText[confirm.kind].body}` : undefined}
        footer={
          confirm && (
            <>
              <Button variant="ghost" onClick={() => setConfirm(null)}>
                Huỷ
              </Button>
              <Button variant={confirmText[confirm.kind].danger ? 'danger' : 'primary'} loading={rotate.isPending || revoke.isPending || remove.isPending} onClick={() => void runConfirm()}>
                {confirmText[confirm.kind].action}
              </Button>
            </>
          )
        }
      />
    </div>
  );
}
