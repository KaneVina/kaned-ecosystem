import { useEffect, useMemo, useState } from 'react';
import { useOnChange, usePageParams } from '@/lib/usePageParams';
import { ClipboardPaste, ExternalLink, Pencil, Plus, SearchX, Trash2, UsersRound, X } from 'lucide-react';
import {
  LECTURER_GENDERS,
  ageFrom,
  LECTURER_GENDER_LABELS,
  LECTURER_KINDS,
  LECTURER_KIND_LABELS,
  LECTURER_LINK_LABELS,
  lecturerInputSchema,
  lecturerLinkKind,
  parseLecturerSheet,
  type LecturerDto,
  departmentName,
  type DepartmentDto,
  type LecturerGender,
  type LecturerKind,
  type LecturerLinkDto,
} from '@kaned/shared';
import { Field } from '@/components/ui/Field';
import { useToast } from '@/providers/ToastProvider';
import { http, toApiError } from '@/lib/api';
import { useQuery } from '@tanstack/react-query';
import { fmtInt } from '@/lib/format';
import { cn } from '@/lib/cn';
import { LecturerAvatar } from '@/features/lecturers/LecturerProfile';
import { useDeleteLecturer, useImportLecturers, useLecturersAdmin, useSaveLecturer, useUniversitiesAdmin } from './api';
import { ActionMenu, AdminHead, ConfirmDialog, Dialog, EmptyBlock, EmptyRow, FilterBar, Pager, SearchBox, Sheet, TableSkeleton, useDebounced, type ConfirmState } from './ui';
import { useAdminCrumbs } from './AdminShell';
import '@/features/lecturers/lecturers.css';
import { Picker } from '@/components/ui/Picker';

const SIZES = [25, 50] as const;

export function LecturersPage() {
  const toast = useToast();
  const { data: universities = [] } = useUniversitiesAdmin();
  const [q, setQ] = useState('');
  const [uni, setUni] = useState('');
  const [kind, setKind] = useState<LecturerKind | ''>('');
  const { page, size, setPage, setSize } = usePageParams('admin-lecturers', SIZES, 25);
  const dq = useDebounced(q);
  const { data, isLoading } = useLecturersAdmin({ q: dq || undefined, universityId: uni || undefined, kind: kind || undefined, page, pageSize: size });
  const remove = useDeleteLecturer();
  const [editing, setEditing] = useState<LecturerDto | null>(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  useAdminCrumbs([{ label: 'Giảng viên' }]);
  useOnChange(() => setPage(1), [dq, uni, kind]);

  const askDelete = (l: LecturerDto) =>
    setConfirm({
      title: `Xoá ${l.fullName}?`,
      body: (
        <>
          Hồ sơ <b>{l.code}</b> bị xoá khỏi danh bạ.
          {l.documentCount > 0 && ` ${l.documentCount} tài liệu đang gắn với giảng viên này vẫn giữ tên, nhưng không mở được hồ sơ nữa.`}
        </>
      ),
      confirmLabel: 'Xoá giảng viên',
      run: () =>
        remove.mutateAsync(l.id).then(
          () => toast.success('Đã xoá giảng viên', l.fullName),
          (e) => {
            toast.error('Không xoá được', toApiError(e).message);
            throw e;
          },
        ),
    });

  return (
    <>
      <AdminHead
        title="Giảng viên & cán bộ"
        count={data?.total}
        description="Danh bạ cho Tra cứu thông tin học đường. Người đăng tài liệu chọn giảng viên từ đây để tài liệu dẫn tới hồ sơ."
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setImporting(true)}>
              <ClipboardPaste className="ic" />
              Dán từ Excel
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
              <Plus className="ic" />
              Thêm người
            </button>
          </>
        }
      />
      <section className="adm-panel">
        <FilterBar active={[uni, kind].filter(Boolean).length} search={<SearchBox value={q} onChange={setQ} placeholder="Tìm theo tên, mã, bộ môn, email…" />}>
          <Picker className="select" style={{ maxWidth: 260 }} value={uni} onChange={(e) => setUni(e.target.value)} aria-label="Lọc theo trường">
            <option value="">Tất cả trường</option>
            {universities.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code} · {u.nameVi}
              </option>
            ))}
          </Picker>
          <div className="seg" role="group" aria-label="Lọc theo loại">
            {(['', ...LECTURER_KINDS] as const).map((k) => (
              <button key={k || 'all'} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
                {k ? LECTURER_KIND_LABELS[k] : 'Tất cả'}
              </button>
            ))}
          </div>
        </FilterBar>
        <div className="adm-table-wrap">
          <table className="adm-table is-clickable">
            <thead>
              <tr>
                <th>Giảng viên</th>
                <th>Bộ môn</th>
                <th>Liên hệ</th>
                <th className="num">Tài liệu</th>
                <th className="w-menu" aria-label="Thao tác" />
              </tr>
            </thead>
            {isLoading ? (
              <TableSkeleton cols={5} rows={5} />
            ) : !data?.items.length ? (
              <EmptyRow cols={5}>
                {dq || uni || kind ? (
                  <EmptyBlock icon={SearchX} title="Không có giảng viên khớp" text="Thử từ khoá khác hoặc bỏ bộ lọc trường." />
                ) : (
                  <EmptyBlock
                    icon={UsersRound}
                    title="Chưa có giảng viên nào"
                    text="Thêm từng người, hoặc dán cả danh sách từ Excel (Mã, Họ tên, Bộ môn, Giới tính, SĐT, Email, Mô tả, Liên kết)."
                    action={
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => setImporting(true)}>
                        <ClipboardPaste className="ic" />
                        Dán từ Excel
                      </button>
                    }
                  />
                )}
              </EmptyRow>
            ) : (
              <tbody>
                {data.items.map((l) => (
                  <tr key={l.id} onClick={() => setEditing(l)}>
                    <td style={{ maxWidth: 0, width: '36%' }}>
                      <div className="cell">
                        <LecturerAvatar l={l} size={36} />
                        <div style={{ minWidth: 0 }}>
                          <span className="cell-title">{l.fullName}</span>
                          <span className="cell-sub">
                            <b>{l.code}</b> · {LECTURER_KIND_LABELS[l.kind]} · {l.university.code}
                            {l.gender ? ` · ${LECTURER_GENDER_LABELS[l.gender]}` : ''}
                            {ageFrom(l.birthDate) != null ? ` · ${ageFrom(l.birthDate)} tuổi` : ''}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td>{l.department ?? <span className="cell-sub">—</span>}</td>
                    <td>
                      <span className="cell-title" style={{ fontWeight: 500 }}>
                        {l.email ?? '—'}
                      </span>
                      <span className="cell-sub">
                        {l.phone ?? 'Chưa có SĐT'}
                        {l.links.length ? ` · ${l.links.length} liên kết` : ''}
                      </span>
                    </td>
                    <td className="num">{fmtInt(l.documentCount)}</td>
                    <td className="w-menu" onClick={(e) => e.stopPropagation()}>
                      <ActionMenu
                        label={`Thao tác cho ${l.fullName}`}
                        items={[
                          { label: 'Sửa thông tin', icon: Pencil, onSelect: () => setEditing(l) },
                          { label: 'Xem hồ sơ', icon: ExternalLink, onSelect: () => window.open(`/app/school-info/lecturers/${l.id}`, '_blank', 'noopener') },
                          'separator',
                          { label: 'Xoá giảng viên', icon: Trash2, danger: true, onSelect: () => askDelete(l) },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>
        {data && data.total > 0 && <Pager page={page} total={data.total} size={size} sizes={SIZES} onPage={setPage} onSize={setSize} unit="giảng viên" />}
      </section>

      <LecturerForm
        open={creating || Boolean(editing)}
        lecturer={editing}
        defaultUniversity={uni || universities[0]?.id || ''}
        universities={universities}
        onClose={() => (setCreating(false), setEditing(null))}
      />
      <ImportDialog open={importing} onClose={() => setImporting(false)} universities={universities} defaultUniversity={uni || universities[0]?.id || ''} />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

type Uni = { id: string; code: string; nameVi: string };

interface Draft {
  universityId: string;
  kind: LecturerKind;
  code: string;
  fullName: string;
  department: string;
  departmentId: string;
  gender: LecturerGender | '';
  birthDate: string;
  phone: string;
  email: string;
  description: string;
  links: Array<{ label: string; url: string }>;
}

const toDraft = (l: LecturerDto | null, uni: string): Draft =>
  l
    ? {
        universityId: l.university.id,
        kind: l.kind,
        code: l.code,
        fullName: l.fullName,
        department: l.department ?? '',
        departmentId: l.departmentId ?? '',
        gender: l.gender ?? '',
        birthDate: l.birthDate ?? '',
        phone: l.phone ?? '',
        email: l.email ?? '',
        description: l.description ?? '',
        links: l.links.map((x) => ({ label: x.label ?? '', url: x.url })),
      }
    : { universityId: uni, kind: 'LECTURER', code: '', fullName: '', department: '', departmentId: '', gender: '', birthDate: '', phone: '', email: '', description: '', links: [] };

function LecturerForm({
  open,
  onClose,
  lecturer,
  universities,
  defaultUniversity,
}: {
  open: boolean;
  onClose: () => void;
  lecturer: LecturerDto | null;
  universities: Uni[];
  defaultUniversity: string;
}) {
  const toast = useToast();
  const save = useSaveLecturer();
  const [d, setD] = useState<Draft>(() => toDraft(null, defaultUniversity));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const departments = useLecturersAdmin({ universityId: d.universityId || undefined, page: 1, pageSize: 60 });
  // Administrative offices (phòng ban) of the school, for staff.
  const offices = useQuery({
    queryKey: ['admin', 'school-info', d.universityId, 'departments'],
    queryFn: async () => (await http.get<DepartmentDto[]>(`/admin/universities/${d.universityId}/departments`)).data,
    enabled: open && Boolean(d.universityId) && d.kind === 'STAFF',
  });
  const deptOptions = useMemo(() => [...new Set((departments.data?.items ?? []).map((x) => x.department).filter(Boolean))] as string[], [departments.data]);

  useEffect(() => {
    if (!open) return;
    setD(toDraft(lecturer, defaultUniversity));
    setErrors({});
  }, [open, lecturer, defaultUniversity]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  // The learning link lives with the timetable, by lecturer code, so it also works for codes without a profile.
  const [classLink, setClassLink] = useState('');
  const linkQ = useQuery({
    queryKey: ['admin', 'lecturer-link', lecturer?.university.id, lecturer?.code],
    queryFn: async () => (await http.get<LecturerLinkDto[]>(`/admin/timetable/universities/${lecturer!.university.id}/lecturer-links`, { params: { codes: lecturer!.code } })).data[0]?.url ?? '',
    enabled: open && Boolean(lecturer),
  });
  useEffect(() => {
    if (open) setClassLink(lecturer ? (linkQ.data ?? '') : '');
  }, [open, lecturer, linkQ.data]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const links = d.links.filter((l) => l.url.trim()).map((l) => ({ label: l.label.trim() || null, url: l.url.trim() }));
    const parsed = lecturerInputSchema.safeParse({ ...d, departmentId: d.kind === 'STAFF' && d.departmentId ? d.departmentId : null, gender: d.gender || null, birthDate: d.birthDate || null, links });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) {
        const key = i.path[0] === 'links' ? `links.${i.path[1]}` : String(i.path[0]);
        next[key] ??= i.message;
      }
      return setErrors(next);
    }
    const link = classLink.trim();
    if (link && !/^https?:\/\//i.test(link)) return setErrors({ classLink: 'Link phải bắt đầu bằng http:// hoặc https://' });
    try {
      const saved = await save.mutateAsync({ id: lecturer?.id, input: parsed.data });
      if (link !== (linkQ.data ?? '') || (!lecturer && link))
        await http.put(`/admin/timetable/universities/${saved.university.id}/lecturer-links`, { code: saved.code, url: link || null }, { headers: { 'Idempotency-Key': crypto.randomUUID() } });
      toast.success(lecturer ? 'Đã lưu giảng viên' : 'Đã thêm giảng viên', `${saved.fullName} (${saved.code})`);
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      if (apiErr.fields) setErrors(apiErr.fields);
      toast.error('Không lưu được', apiErr.message);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={lecturer ? `Sửa ${lecturer.fullName}` : `Thêm ${LECTURER_KIND_LABELS[d.kind].toLowerCase()}`}
      description="Sinh viên đã đăng nhập xem được các thông tin này trong Tra cứu thông tin học đường."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={save.isPending}>
            Huỷ
          </button>
          <button type="submit" form="lec-form" className={cn('btn btn-primary', save.isPending && 'is-loading')} disabled={save.isPending}>
            {lecturer ? 'Lưu thay đổi' : `Thêm ${LECTURER_KIND_LABELS[d.kind].toLowerCase()}`}
          </button>
        </>
      }
    >
      <form id="lec-form" className="sheet-section" onSubmit={submit} noValidate>
        <div className="form-grid">
          <Field label="Trường" htmlFor="lf-uni" required error={errors.universityId} className="span-2">
            <Picker id="lf-uni" className="select" value={d.universityId} onChange={(e) => set('universityId', e.target.value)}>
              <option value="">Chọn trường</option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} · {u.nameVi}
                </option>
              ))}
            </Picker>
          </Field>
          <div className="field span-2">
            <span className="label">Loại</span>
            <div className="radio-row" role="radiogroup" aria-label="Loại">
              {LECTURER_KINDS.map((k) => (
                <label key={k} className="radio-tile">
                  <input type="radio" name="lf-kind" checked={d.kind === k} onChange={() => set('kind', k)} />
                  <b>{LECTURER_KIND_LABELS[k]}</b>
                  <span>{k === 'LECTURER' ? 'Dạy các môn học của trường.' : 'Phòng ban, công tác sinh viên, hỗ trợ học vụ…'}</span>
                </label>
              ))}
            </div>
          </div>
          <Field label="Họ và tên" htmlFor="lf-name" required error={errors.fullName} className="span-2">
            <input id="lf-name" className="input" maxLength={120} placeholder="Nguyễn Thị Hoàng" value={d.fullName} onChange={(e) => set('fullName', e.target.value)} />
          </Field>
          <Field label={`Mã ${LECTURER_KIND_LABELS[d.kind].toLowerCase()}`} htmlFor="lf-code" required error={errors.code} hint="Mã của trường, ví dụ HoangNT.">
            <input id="lf-code" className="input" maxLength={32} value={d.code} onChange={(e) => set('code', e.target.value)} />
          </Field>
          <Field label="Giới tính" htmlFor="lf-gender">
            <Picker id="lf-gender" className="select" value={d.gender} onChange={(e) => set('gender', e.target.value as LecturerGender | '')}>
              <option value="">Không ghi</option>
              {LECTURER_GENDERS.map((g) => (
                <option key={g} value={g}>
                  {LECTURER_GENDER_LABELS[g]}
                </option>
              ))}
            </Picker>
          </Field>
          <Field label="Ngày sinh" htmlFor="lf-birth" error={errors.birthDate} hint={ageFrom(d.birthDate) != null ? `${ageFrom(d.birthDate)} tuổi tính đến hôm nay.` : 'Tuổi tự tính theo ngày hiện tại.'}>
            <input id="lf-birth" className="input" type="date" min="1900-01-01" max={new Date().toISOString().slice(0, 10)} value={d.birthDate} onChange={(e) => set('birthDate', e.target.value)} />
          </Field>
          {d.kind === 'STAFF' && (
            <Field label="Phòng ban" htmlFor="lf-office" error={errors.departmentId} className="span-2" hint={offices.data?.length ? 'Cán bộ hiện trong phòng ban này ở Tra cứu thông tin học đường.' : 'Trường chưa có phòng ban: thêm ở trang Trường học → Thông tin học đường.'}>
              <Picker
                id="lf-office"
                className="select"
                value={d.departmentId}
                onChange={(e) => {
                  const o = offices.data?.find((x) => x.id === e.target.value);
                  setD((x) => ({ ...x, departmentId: e.target.value, department: o ? (departmentName(o) ?? x.department) : x.department }));
                }}
              >
                <option value="">Không gắn phòng ban</option>
                {(offices.data ?? []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {departmentName(o) ?? 'Phòng ban chưa đặt tên'}
                    {o.name && o.nameEn ? ` (${o.nameEn})` : ''}
                  </option>
                ))}
              </Picker>
            </Field>
          )}
          <Field label={d.kind === 'STAFF' ? 'Đơn vị (chữ)' : 'Bộ môn'} htmlFor="lf-dept" error={errors.department} className="span-2">
            <input id="lf-dept" className="input" list="lf-depts" maxLength={160} placeholder="Kỹ thuật phần mềm" value={d.department} onChange={(e) => set('department', e.target.value)} />
            <datalist id="lf-depts">
              {deptOptions.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
          </Field>
          <Field label="Số điện thoại" htmlFor="lf-phone" error={errors.phone}>
            <input id="lf-phone" className="input" inputMode="tel" maxLength={32} value={d.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
          <Field label="Email" htmlFor="lf-email" error={errors.email}>
            <input id="lf-email" className="input" type="email" maxLength={160} value={d.email} onChange={(e) => set('email', e.target.value)} />
          </Field>
        </div>

        <Field label="Link vào học" htmlFor="lf-class-link" error={errors.classLink} hint="Meet, Teams hoặc Zoom giảng viên dạy. Các buổi học trên thời khoá biểu dùng link này, trừ buổi có link riêng.">
          <input id="lf-class-link" className="input" type="url" inputMode="url" placeholder="https://meet.google.com/…" value={classLink} onChange={(e) => setClassLink(e.target.value)} />
        </Field>

        <div className="field">
          <span className="label">Liên kết</span>
          <p className="hint" style={{ marginTop: 0 }}>
            Portfolio, GitHub, LinkedIn, Google Scholar, trang cá nhân… Tên trang được nhận tự động, nhãn có thể bỏ trống.
          </p>
          <div className="lf-links">
            {d.links.map((l, i) => (
              <div key={i} className={cn('lf-link', errors[`links.${i}`] && 'invalid')}>
                <input
                  className="input"
                  aria-label={`Nhãn liên kết ${i + 1}`}
                  placeholder={l.url ? LECTURER_LINK_LABELS[lecturerLinkKind(l.url)] : 'Nhãn'}
                  maxLength={40}
                  value={l.label}
                  onChange={(e) => set('links', d.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                />
                <input
                  className="input"
                  aria-label={`Địa chỉ liên kết ${i + 1}`}
                  placeholder="https://"
                  inputMode="url"
                  value={l.url}
                  onChange={(e) => set('links', d.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))}
                />
                <button type="button" className="icon-btn" aria-label={`Bỏ liên kết ${i + 1}`} onClick={() => set('links', d.links.filter((_, j) => j !== i))}>
                  <X className="ic ic-sm" />
                </button>
                {errors[`links.${i}`] && <p className="error-text lf-link-err">{errors[`links.${i}`]}</p>}
              </div>
            ))}
            {d.links.length < 10 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => set('links', [...d.links, { label: '', url: '' }])}>
                <Plus className="ic ic-sm" />
                Thêm liên kết
              </button>
            )}
          </div>
        </div>

        <Field label="Mô tả" htmlFor="lf-desc" error={errors.description} hint="Ví dụ: môn đang dạy, giờ tiếp sinh viên, phòng làm việc.">
          <textarea id="lf-desc" className="textarea" rows={4} maxLength={2000} value={d.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
      </form>
    </Sheet>
  );
}

function ImportDialog({ open, onClose, universities, defaultUniversity }: { open: boolean; onClose: () => void; universities: Uni[]; defaultUniversity: string }) {
  const toast = useToast();
  const run = useImportLecturers();
  const [uni, setUni] = useState(defaultUniversity);
  const [text, setText] = useState('');
  const [onExisting, setOnExisting] = useState<'update' | 'skip'>('update');
  useEffect(() => {
    if (open) {
      setUni(defaultUniversity);
      setText('');
    }
  }, [open, defaultUniversity]);
  const parsed = useMemo(() => parseLecturerSheet(text), [text]);

  const submit = async () => {
    try {
      const r = await run.mutateAsync({ universityId: uni, rows: parsed.rows, onExisting });
      toast.success('Đã nhập danh sách', `${r.created} mới, ${r.updated} cập nhật${r.skipped ? `, ${r.skipped} bỏ qua` : ''}.`);
      onClose();
    } catch (e) {
      toast.error('Không nhập được', toApiError(e).message);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="md"
      icon={ClipboardPaste}
      title="Dán danh sách giảng viên"
      description="Chép các dòng từ Excel hoặc Google Sheets (kèm dòng tiêu đề) rồi dán vào đây. Cột: Mã, Họ tên, Loại (Giảng viên/Cán bộ), Bộ môn, Giới tính, SĐT, Email, Mô tả, Liên kết, thứ tự nào cũng được. Không có cột Loại thì tính là giảng viên."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={run.isPending}>
            Huỷ
          </button>
          <button type="button" className={cn('btn btn-primary', run.isPending && 'is-loading')} disabled={!uni || !parsed.rows.length || run.isPending} onClick={submit}>
            Nhập {parsed.rows.length ? fmtInt(parsed.rows.length) : ''} giảng viên
          </button>
        </>
      }
    >
      <div className="lf-import">
        <Picker className="select" value={uni} onChange={(e) => setUni(e.target.value)} aria-label="Trường của các giảng viên">
          <option value="">Chọn trường</option>
          {universities.map((u) => (
            <option key={u.id} value={u.id}>
              {u.code} · {u.nameVi}
            </option>
          ))}
        </Picker>
        <textarea
          className="textarea"
          rows={8}
          spellCheck={false}
          placeholder={'Mã\tHọ tên\tBộ môn\tGiới tính\tSĐT\tEmail\nHoangNT\tNguyễn Thị Hoàng\tKỹ thuật phần mềm\tNữ\t0912345678\thoangnt@fe.edu.vn'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Danh sách giảng viên"
        />
        {text.trim() && (
          <p className={cn('lf-sum', parsed.issues.length && 'has-issues')}>
            {fmtInt(parsed.rows.length)} dòng hợp lệ{parsed.issues.length ? `, ${parsed.issues.length} dòng lỗi sẽ bị bỏ qua` : ''}.
          </p>
        )}
        {parsed.issues.length > 0 && (
          <ul className="lf-issues">
            {parsed.issues.slice(0, 5).map((x) => (
              <li key={x}>{x}</li>
            ))}
            {parsed.issues.length > 5 && <li>… và {parsed.issues.length - 5} dòng khác</li>}
          </ul>
        )}
        <div className="radio-row" role="radiogroup" aria-label="Mã đã có">
          <label className="radio-tile">
            <input type="radio" name="lf-exist" checked={onExisting === 'update'} onChange={() => setOnExisting('update')} />
            <b>Cập nhật người đã có</b>
            <span>Mã trùng thì ghi đè thông tin mới.</span>
          </label>
          <label className="radio-tile">
            <input type="radio" name="lf-exist" checked={onExisting === 'skip'} onChange={() => setOnExisting('skip')} />
            <b>Giữ nguyên người đã có</b>
            <span>Chỉ thêm mã chưa có.</span>
          </label>
        </div>
      </div>
    </Dialog>
  );
}
