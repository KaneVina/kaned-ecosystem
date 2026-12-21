import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, ImageUp, Link2, MapPin, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import {
  RESOURCE_CATEGORIES,
  RESOURCE_CATEGORY_LABELS,
  campusInputSchema,
  departmentInputSchema,
  departmentName,
  resourceInputSchema,
  type CampusDto,
  type DepartmentDto,
  type ResourceCategory,
  type ResourceDto,
  type SchoolOverviewDto,
} from '@kaned/shared';
import { http, toApiError } from '@/lib/api';
import { useToast } from '@/providers/ToastProvider';
import { uploadToCloudinary } from '@/features/library/queries';
import { ConfirmDialog, EmptyBlock, Sheet, type ConfirmState } from './ui';
import { Picker } from '@/components/ui/Picker';

type Kind = 'campus' | 'department' | 'resource';
const keys = {
  overview: (id: string) => ['school-info', id, 'overview'],
  campuses: (id: string) => ['admin', 'school-info', id, 'campuses'],
  departments: (id: string) => ['admin', 'school-info', id, 'departments'],
  resources: (id: string) => ['admin', 'school-info', id, 'resources'],
};

/** Admin: the school's logo and website, campuses, administrative offices and useful links. */
export function SchoolInfoAdmin({ universityId }: { universityId: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const overview = useQuery({ queryKey: keys.overview(universityId), queryFn: async () => (await http.get<SchoolOverviewDto>(`/school-info/${universityId}/overview`)).data });
  const campuses = useQuery({ queryKey: keys.campuses(universityId), queryFn: async () => (await http.get<CampusDto[]>(`/admin/universities/${universityId}/campuses`)).data });
  const deps = useQuery({ queryKey: keys.departments(universityId), queryFn: async () => (await http.get<DepartmentDto[]>(`/admin/universities/${universityId}/departments`)).data });
  const res = useQuery({ queryKey: keys.resources(universityId), queryFn: async () => (await http.get<ResourceDto[]>(`/admin/universities/${universityId}/resources`)).data });
  const [edit, setEdit] = useState<{ kind: Kind; item?: CampusDto | DepartmentDto | ResourceDto } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['school-info', universityId] });
    void qc.invalidateQueries({ queryKey: ['admin', 'school-info', universityId] });
  };
  const remove = (kind: Kind, id: string, name: string) =>
    setConfirm({
      title: `Xoá ${kind === 'campus' ? 'cơ sở' : kind === 'department' ? 'phòng ban' : 'tài nguyên'} "${name}"?`,
      body: kind === 'department' ? 'Cán bộ của phòng ban vẫn giữ tên đơn vị dạng chữ.' : 'Không hoàn tác được.',
      confirmLabel: 'Xoá',
      run: async () => {
        await http.delete(`/admin/${kind === 'campus' ? 'campuses' : kind === 'department' ? 'departments' : 'resources'}/${id}`);
        toast.success('Đã xoá');
        refresh();
      },
    });

  return (
    <div className="si-adm">
      <Profile universityId={universityId} overview={overview.data} onSaved={refresh} />

      <Block
        icon={MapPin}
        title="Cơ sở"
        count={campuses.data?.length}
        onAdd={() => setEdit({ kind: 'campus' })}
        loading={campuses.isLoading}
        empty="Chưa có cơ sở nào. Chỉ thêm thông tin đã kiểm chứng."
        rows={(campuses.data ?? []).map((c) => ({
          id: c.id,
          title: (
            <>
              {c.name}
              {c.isMain && (
                <span className="si-adm-main">
                  <Star className="ic ic-xs" />
                  Cơ sở chính
                </span>
              )}
            </>
          ),
          sub: c.address ?? '',
          onEdit: () => setEdit({ kind: 'campus', item: c }),
          onDelete: () => remove('campus', c.id, c.name),
        }))}
      />
      <Block
        icon={Building2}
        title="Phòng ban"
        count={deps.data?.length}
        onAdd={() => setEdit({ kind: 'department' })}
        loading={deps.isLoading}
        empty="Chưa có phòng ban nào. Phòng ban là đơn vị hành chính (đào tạo, công tác sinh viên…), không phải khoa."
        rows={(deps.data ?? []).map((d) => ({
          id: d.id,
          title: departmentName(d) ?? 'Phòng ban chưa đặt tên',
          sub: [d.name && d.nameEn, d.code, d.email, d.phone, `${d.staffCount} cán bộ`].filter(Boolean).join(' · '),
          onEdit: () => setEdit({ kind: 'department', item: d }),
          onDelete: () => remove('department', d.id, departmentName(d) ?? 'chưa đặt tên'),
        }))}
      />
      <Block
        icon={Link2}
        title="Tài nguyên"
        count={res.data?.length}
        onAdd={() => setEdit({ kind: 'resource' })}
        loading={res.isLoading}
        empty="Chưa có liên kết nào: cổng thông tin, quy chế, biểu mẫu…"
        rows={(res.data ?? []).map((r) => ({
          id: r.id,
          title: r.title,
          sub: `${RESOURCE_CATEGORY_LABELS[r.category]} · ${r.url}`,
          onEdit: () => setEdit({ kind: 'resource', item: r }),
          onDelete: () => remove('resource', r.id, r.title),
        }))}
      />

      {edit && <EditSheet universityId={universityId} edit={edit} onClose={() => setEdit(null)} onSaved={refresh} />}
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

function Profile({ universityId, overview, onSaved }: { universityId: string; overview?: SchoolOverviewDto; onSaved: () => void }) {
  const toast = useToast();
  const [logo, setLogo] = useState('');
  const [web, setWeb] = useState('');
  const [busy, setBusy] = useState(false);
  const [upPct, setUpPct] = useState<number | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setLogo(overview?.university.logoUrl ?? '');
    setWeb(overview?.university.website ?? '');
  }, [overview]);
  const save = async (next?: { logoUrl?: string }) => {
    setBusy(true);
    try {
      await http.patch(`/admin/universities/${universityId}/profile`, { logoUrl: next?.logoUrl ?? (logo.trim() || null), website: web.trim() || null });
      toast.success('Đã lưu logo và website');
      onSaved();
    } catch (e) {
      toast.error(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="adm-panel si-adm-block">
      <div className="adm-panel-head">
        <h2>Logo và website</h2>
      </div>
      <div className="si-adm-profile">
        <span className="si-adm-logo">{logo ? <img src={logo} alt="Logo trường" /> : <span>{overview?.university.code.slice(0, 4) ?? '—'}</span>}</span>
        <div className="si-adm-fields">
          <label className="field">
            <span className="label">Logo (liên kết ảnh)</span>
            <input className="input" value={logo} onChange={(e) => setLogo(e.target.value)} placeholder="https://…/logo.png" />
          </label>
          <label className="field">
            <span className="label">Website</span>
            <input className="input" value={web} onChange={(e) => setWeb(e.target.value)} placeholder="https://…" />
          </label>
          <div className="si-adm-acts">
            <input
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                if (f.size > 2 * 1024 * 1024) return toast.error('Ảnh tối đa 2 MB');
                try {
                  setUpPct(0);
                  const out = await uploadToCloudinary(f, setUpPct);
                  setLogo(out.url);
                  await save({ logoUrl: out.url });
                } catch (x) {
                  toast.error('Tải ảnh lên không thành công', toApiError(x).message);
                } finally {
                  setUpPct(null);
                }
              }}
            />
            <button type="button" className="btn btn-secondary btn-sm" disabled={upPct !== null} onClick={() => file.current?.click()}>
              <ImageUp className="ic" />
              {upPct !== null ? `Đang tải ${upPct}%` : 'Tải logo lên'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => save()}>
              Lưu
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Block({
  icon: Icon,
  title,
  count,
  onAdd,
  loading,
  empty,
  rows,
}: {
  icon: typeof MapPin;
  title: string;
  count?: number;
  onAdd: () => void;
  loading: boolean;
  empty: string;
  rows: Array<{ id: string; title: React.ReactNode; sub: string; onEdit: () => void; onDelete: () => void }>;
}) {
  return (
    <section className="adm-panel si-adm-block">
      <div className="adm-panel-head">
        <h2>
          {title} {count != null && <span className="n">{count}</span>}
        </h2>
        <span className="spacer" />
        <button type="button" className="btn btn-soft btn-sm" onClick={onAdd}>
          <Plus className="ic" />
          Thêm
        </button>
      </div>
      {loading ? (
        <div style={{ padding: 16 }}>
          <div className="skel" style={{ height: 80 }} />
        </div>
      ) : !rows.length ? (
        <EmptyBlock icon={Icon} title={`Chưa có ${title.toLowerCase()}`} text={empty} />
      ) : (
        <ul className="si-adm-list">
          {rows.map((r) => (
            <li key={r.id}>
              <span className="si-adm-t">
                <b>{r.title}</b>
                {r.sub && <small>{r.sub}</small>}
              </span>
              <button type="button" className="icon-btn" aria-label="Sửa" onClick={r.onEdit}>
                <Pencil className="ic ic-sm" />
              </button>
              <button type="button" className="icon-btn" aria-label="Xoá" onClick={r.onDelete}>
                <Trash2 className="ic ic-sm" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Form = Record<string, string | boolean>;
const FIELDS: Record<Kind, Array<{ k: string; label: string; type?: 'text' | 'textarea' | 'check' | 'select' | 'number'; ph?: string }>> = {
  campus: [
    { k: 'name', label: 'Tên cơ sở', ph: 'Hà Nội' },
    { k: 'address', label: 'Địa chỉ' },
    { k: 'mapUrl', label: 'Liên kết bản đồ', ph: 'https://maps.google.com/…' },
    { k: 'sortOrder', label: 'Thứ tự', type: 'number' },
    { k: 'isMain', label: 'Cơ sở chính', type: 'check' },
  ],
  department: [
    { k: 'name', label: 'Tên tiếng Việt', ph: 'Phòng Tổ chức và Quản lý đào tạo' },
    { k: 'nameEn', label: 'Tên tiếng Anh', ph: 'Academic Affairs Office' },
    { k: 'code', label: 'Mã', ph: 'P.ĐT' },
    { k: 'description', label: 'Mô tả', type: 'textarea' },
    { k: 'email', label: 'Email' },
    { k: 'phone', label: 'Điện thoại' },
    { k: 'website', label: 'Website' },
    { k: 'location', label: 'Vị trí', ph: 'Tầng 2, toà Alpha' },
    { k: 'sortOrder', label: 'Thứ tự', type: 'number' },
  ],
  resource: [
    { k: 'title', label: 'Tiêu đề' },
    { k: 'url', label: 'Liên kết', ph: 'https://…' },
    { k: 'category', label: 'Nhóm', type: 'select' },
    { k: 'description', label: 'Mô tả', type: 'textarea' },
    { k: 'sortOrder', label: 'Thứ tự', type: 'number' },
  ],
};

function EditSheet({ universityId, edit, onClose, onSaved }: { universityId: string; edit: { kind: Kind; item?: CampusDto | DepartmentDto | ResourceDto }; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const item = edit.item as unknown as Record<string, unknown> | undefined;
  const [f, setF] = useState<Form>(() => Object.fromEntries(FIELDS[edit.kind].map((x) => [x.k, x.type === 'check' ? Boolean(item?.[x.k]) : item?.[x.k] != null ? String(item[x.k]) : x.k === 'category' ? 'OTHER' : x.k === 'sortOrder' ? '0' : ''])));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const schema = edit.kind === 'campus' ? campusInputSchema : edit.kind === 'department' ? departmentInputSchema : resourceInputSchema;
  const path = edit.kind === 'campus' ? 'campuses' : edit.kind === 'department' ? 'departments' : 'resources';
  const save = useMutation({
    mutationFn: async () => {
      const body = { ...f, sortOrder: Number(f.sortOrder) || 0 };
      const parsed = schema.safeParse(body);
      if (!parsed.success) {
        setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
        throw new Error('invalid');
      }
      if (edit.item) await http.put(`/admin/${path}/${edit.item.id}`, parsed.data);
      else await http.post(`/admin/universities/${universityId}/${path}`, parsed.data);
    },
    onSuccess: () => {
      toast.success('Đã lưu');
      onSaved();
      onClose();
    },
    onError: (e) => {
      if ((e as Error).message === 'invalid') return;
      const a = toApiError(e);
      if (a.fields) setErrors(a.fields);
      toast.error(a.message);
    },
  });
  const noun = edit.kind === 'campus' ? 'cơ sở' : edit.kind === 'department' ? 'phòng ban' : 'tài nguyên';
  return (
    <Sheet
      open
      onClose={onClose}
      title={edit.item ? `Sửa ${noun}` : `Thêm ${noun}`}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Huỷ
          </button>
          <button type="button" className="btn btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
            Lưu
          </button>
        </>
      }
    >
      <div className="si-adm-form">
        {edit.kind === 'department' && <p className="hint si-adm-note">Mục nào cũng không bắt buộc: điền phần trường có, để trống phần còn lại.</p>}
        {FIELDS[edit.kind].map((x) => (
          <label key={x.k} className={`field${errors[x.k] ? ' invalid' : ''}${x.type === 'check' ? ' si-adm-check' : ''}`}>
            {x.type === 'check' ? (
              <>
                <input type="checkbox" checked={Boolean(f[x.k])} onChange={(e) => setF((v) => ({ ...v, [x.k]: e.target.checked }))} />
                <span>{x.label}</span>
              </>
            ) : (
              <>
                <span className="label">{x.label}</span>
                {x.type === 'textarea' ? (
                  <textarea className="textarea" rows={3} value={String(f[x.k] ?? '')} onChange={(e) => setF((v) => ({ ...v, [x.k]: e.target.value }))} />
                ) : x.type === 'select' ? (
                  <Picker className="input" value={String(f[x.k])} onChange={(e) => setF((v) => ({ ...v, [x.k]: e.target.value as ResourceCategory }))}>
                    {RESOURCE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {RESOURCE_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </Picker>
                ) : (
                  <input className="input" type={x.type === 'number' ? 'number' : 'text'} min={0} value={String(f[x.k] ?? '')} placeholder={x.ph} onChange={(e) => setF((v) => ({ ...v, [x.k]: e.target.value }))} />
                )}
              </>
            )}
            {errors[x.k] && <span className="field-error">{errors[x.k]}</span>}
          </label>
        ))}
      </div>
    </Sheet>
  );
}
