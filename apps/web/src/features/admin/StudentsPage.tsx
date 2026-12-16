import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, CalendarDays, GraduationCap, IdCard, Link2, Mail, Pencil, Plus, SearchX, ShieldBan, ShieldCheck, Trash2, UserRound, UsersRound } from 'lucide-react';
import {
  STUDENT_GENDERS,
  STUDENT_GENDER_LABELS,
  STUDENT_MAX_TERM,
  STUDY_STATUSES,
  STUDY_STATUS_LABELS,
  ageFrom,
  studentBlacklistSchema,
  studentInputSchema,
  studyLine,
  type StudentDto,
  type StudentGender,
  type StudyStatus,
} from '@kaned/shared';
import { Field } from '@/components/ui/Field';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtRelative } from '@/lib/format';
import { useOnChange, usePageParams } from '@/lib/usePageParams';
import { useBlacklistStudent, useDeleteStudent, useSaveStudent, useStudentStats, useStudents, useUniversitiesAdmin } from './api';
import { ActionMenu, AdminHead, ConfirmDialog, Dialog, EmptyBlock, EmptyRow, Pager, SearchBox, Sheet, StatCard, TableSkeleton, useDebounced, type ConfirmState } from './ui';
import { useAdminCrumbs } from './AdminShell';

const SIZES = [25, 50, 100] as const;
type List = '' | 'only' | 'clean';

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
const STATUS_TONE: Record<StudyStatus, string> = { STUDYING: 'green', RESERVED: 'amber', SUSPENDED: 'red', DROPPED: 'gray', GRADUATED: 'violet' };

export function StudentsPage() {
  const toast = useToast();
  const { data: universities = [] } = useUniversitiesAdmin();
  const [q, setQ] = useState('');
  const [uni, setUni] = useState('');
  const [status, setStatus] = useState<StudyStatus | ''>('');
  const [list, setList] = useState<List>('');
  const { page, size, setPage, setSize } = usePageParams('admin-students', SIZES, 25);
  const dq = useDebounced(q);
  const { data, isLoading, isError, refetch } = useStudents({ q: dq || undefined, universityId: uni || undefined, status: status || undefined, list: list || undefined, page, pageSize: size });
  const stats = useStudentStats(uni || undefined);
  const remove = useDeleteStudent();
  const unlist = useBlacklistStudent();
  const [editing, setEditing] = useState<StudentDto | null>(null);
  const [creating, setCreating] = useState(false);
  const [banning, setBanning] = useState<StudentDto | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  useAdminCrumbs([{ label: 'Sinh viên' }]);
  useOnChange(() => setPage(1), [dq, uni, status, list]);
  const filtered = Boolean(dq || uni || status || list);
  const s = stats.data;

  const askDelete = (st: StudentDto) =>
    setConfirm({
      title: `Xoá hồ sơ ${st.fullName}?`,
      body: <>Hồ sơ{st.studentCode ? <> <b>{st.studentCode}</b></> : null} bị xoá hẳn, kể cả ghi chú và blacklist. Tài khoản Kaned (nếu có) không bị ảnh hưởng.</>,
      confirmLabel: 'Xoá hồ sơ',
      run: () =>
        remove.mutateAsync(st.id).then(
          () => toast.success('Đã xoá hồ sơ', st.fullName),
          (e) => {
            toast.error('Không xoá được', toApiError(e).message);
            throw e;
          },
        ),
    });
  const askUnlist = (st: StudentDto) =>
    setConfirm({
      title: `Gỡ ${st.fullName} khỏi blacklist?`,
      body: <>Lý do hiện tại: “{st.blacklistReason}”. Lý do sẽ bị xoá cùng.</>,
      confirmLabel: 'Gỡ khỏi blacklist',
      safe: true,
      run: () =>
        unlist.mutateAsync({ id: st.id, input: { blacklisted: false } }).then(
          () => toast.success('Đã gỡ khỏi blacklist', st.fullName),
          (e) => {
            toast.error('Không gỡ được', toApiError(e).message);
            throw e;
          },
        ),
    });

  return (
    <>
      <AdminHead
        title="Sinh viên"
        count={data?.total}
        description="Hồ sơ sinh viên chỉ quản trị viên xem được: liên hệ, tình trạng học tập, ghi chú và blacklist."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <Plus className="ic" />
            Thêm sinh viên
          </button>
        }
      />
      <div className="adm-stats stu-stats">
        <StatCard icon={UsersRound} label="Tổng hồ sơ" value={s?.total} sub={s && `${s.withAccount} có tài khoản Kaned`} />
        <StatCard icon={GraduationCap} label="Đang học" value={s?.byStatus.STUDYING} sub={s && `${s.byStatus.RESERVED} bảo lưu · ${s.byStatus.GRADUATED} tốt nghiệp`} />
        <StatCard icon={CalendarDays} label="Đình chỉ / thôi học" value={s ? s.byStatus.SUSPENDED + s.byStatus.DROPPED : undefined} />
        <StatCard icon={ShieldBan} label="Blacklist" value={s?.blacklisted} attention={Boolean(s?.blacklisted)} sub={s?.blacklisted ? 'Bấm lọc “Blacklist” để xem' : 'Chưa có ai'} />
      </div>
      <section className="adm-panel">
        <div className="adm-toolbar">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm tên, MSSV, email, số điện thoại…" />
          <select className="select" style={{ maxWidth: 240 }} value={uni} onChange={(e) => setUni(e.target.value)} aria-label="Lọc theo trường">
            <option value="">Tất cả trường</option>
            {universities.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code} · {u.nameVi}
              </option>
            ))}
          </select>
          <select className="select" style={{ maxWidth: 190 }} value={status} onChange={(e) => setStatus(e.target.value as StudyStatus | '')} aria-label="Lọc theo tình trạng học tập">
            <option value="">Mọi tình trạng</option>
            {STUDY_STATUSES.map((x) => (
              <option key={x} value={x}>
                {STUDY_STATUS_LABELS[x]}
              </option>
            ))}
          </select>
          <div className="seg" role="group" aria-label="Blacklist">
            {(
              [
                ['', 'Tất cả'],
                ['only', 'Blacklist'],
                ['clean', 'Không blacklist'],
              ] as const
            ).map(([k, l]) => (
              <button key={k || 'all'} type="button" aria-pressed={list === k} onClick={() => setList(k)}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="adm-table-wrap">
          <table className="adm-table is-clickable stu-table">
            <thead>
              <tr>
                <th>Sinh viên</th>
                <th>Liên hệ</th>
                <th>Học tập gần nhất</th>
                <th>Ghi chú</th>
                <th className="w-menu" aria-label="Thao tác" />
              </tr>
            </thead>
            {isLoading ? (
              <TableSkeleton cols={5} rows={5} />
            ) : isError ? (
              <EmptyRow cols={5}>
                <EmptyBlock
                  icon={SearchX}
                  title="Không tải được danh sách"
                  text="Máy chủ chưa trả lời. Thử lại sau giây lát."
                  action={
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void refetch()}>
                      Thử lại
                    </button>
                  }
                />
              </EmptyRow>
            ) : !data?.items.length ? (
              <EmptyRow cols={5}>
                {filtered ? (
                  <EmptyBlock icon={SearchX} title="Không có sinh viên khớp" text="Thử từ khoá khác hoặc bỏ bớt bộ lọc." />
                ) : (
                  <EmptyBlock
                    icon={IdCard}
                    title="Chưa có hồ sơ sinh viên nào"
                    text="Thêm hồ sơ đầu tiên: họ tên là đủ, các mục khác điền sau cũng được."
                    action={
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
                        <Plus className="ic" />
                        Thêm sinh viên
                      </button>
                    }
                  />
                )}
              </EmptyRow>
            ) : (
              <tbody>
                {data.items.map((st) => {
                  const age = ageFrom(st.birthDate);
                  const line = studyLine(st);
                  return (
                    <tr key={st.id} className={cn(st.blacklisted && 'is-black')} onClick={() => setEditing(st)}>
                      <td style={{ maxWidth: 0, width: '34%' }}>
                        <div className="cell">
                          <span className={cn('stu-av', st.gender === 'FEMALE' && 'is-f', st.gender === 'MALE' && 'is-m')} aria-hidden>
                            {initials(st.fullName)}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <span className="cell-title stu-name">
                              {st.fullName}
                              {st.blacklisted && (
                                <span className="stu-black" title={st.blacklistReason ?? undefined}>
                                  <Ban className="ic" />
                                  Blacklist
                                </span>
                              )}
                            </span>
                            <span className="cell-sub">
                              {st.studentCode ? <b>{st.studentCode}</b> : 'Chưa có MSSV'}
                              {st.university ? ` · ${st.university.code}` : ''}
                              {st.gender ? ` · ${STUDENT_GENDER_LABELS[st.gender]}` : ''}
                              {age != null ? ` · ${age} tuổi` : ''}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="stu-contact">
                        <span className="cell-title" style={{ fontWeight: 500 }}>
                          {st.email ?? '—'}
                        </span>
                        <span className="cell-sub">
                          {st.phone ?? 'Chưa có SĐT'}
                          {st.account && (
                            <>
                              {' · '}
                              <Link to={`/admin/users/${st.account.id}`} className="stu-acc" onClick={(e) => e.stopPropagation()}>
                                <Link2 className="ic" />
                                Tài khoản Kaned
                              </Link>
                            </>
                          )}
                        </span>
                      </td>
                      <td>
                        {line ? (
                          <span className={cn('badge', `badge-${st.studyStatus ? STATUS_TONE[st.studyStatus] : 'gray'}`)}>{line}</span>
                        ) : (
                          <span className="cell-sub">Chưa cập nhật</span>
                        )}
                      </td>
                      <td>
                        <div className="stu-note">{st.blacklisted ? <span className="stu-reason">Lý do: {st.blacklistReason}</span> : (st.note ?? <span className="cell-sub">—</span>)}</div>
                      </td>
                      <td className="w-menu" onClick={(e) => e.stopPropagation()}>
                        <ActionMenu
                          label={`Thao tác cho ${st.fullName}`}
                          items={[
                            { label: 'Sửa hồ sơ', icon: Pencil, onSelect: () => setEditing(st) },
                            st.blacklisted
                              ? { label: 'Sửa lý do blacklist', icon: ShieldBan, onSelect: () => setBanning(st) }
                              : { label: 'Đưa vào blacklist', icon: ShieldBan, onSelect: () => setBanning(st) },
                            ...(st.blacklisted ? [{ label: 'Gỡ khỏi blacklist', icon: ShieldCheck, onSelect: () => askUnlist(st) }] : []),
                            'separator',
                            { label: 'Xoá hồ sơ', icon: Trash2, danger: true, onSelect: () => askDelete(st) },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            )}
          </table>
        </div>
        {data && data.total > 0 && <Pager page={page} total={data.total} size={size} sizes={SIZES} onPage={setPage} onSize={setSize} unit="sinh viên" />}
      </section>

      <StudentForm
        open={creating || Boolean(editing)}
        student={editing}
        universities={universities}
        defaultUniversity={uni}
        onClose={() => (setCreating(false), setEditing(null))}
        onBlacklist={(st) => setBanning(st)}
        onUnlist={askUnlist}
      />
      <BlacklistDialog student={banning} onClose={() => setBanning(null)} />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

type Uni = { id: string; code: string; nameVi: string };
interface Draft {
  fullName: string;
  studentCode: string;
  universityId: string;
  email: string;
  phone: string;
  gender: StudentGender | '';
  birthDate: string;
  studyStatus: StudyStatus | '';
  term: string;
  note: string;
}
const toDraft = (s: StudentDto | null, uni: string): Draft => ({
  fullName: s?.fullName ?? '',
  studentCode: s?.studentCode ?? '',
  universityId: s ? (s.university?.id ?? '') : uni,
  email: s?.email ?? '',
  phone: s?.phone ?? '',
  gender: s?.gender ?? '',
  birthDate: s?.birthDate ?? '',
  studyStatus: s?.studyStatus ?? '',
  term: s?.term ? String(s.term) : '',
  note: s?.note ?? '',
});

function StudentForm({
  open,
  onClose,
  student,
  universities,
  defaultUniversity,
  onBlacklist,
  onUnlist,
}: {
  open: boolean;
  onClose: () => void;
  student: StudentDto | null;
  universities: Uni[];
  defaultUniversity: string;
  onBlacklist: (s: StudentDto) => void;
  onUnlist: (s: StudentDto) => void;
}) {
  const toast = useToast();
  const save = useSaveStudent();
  const [d, setD] = useState<Draft>(() => toDraft(null, defaultUniversity));
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!open) return;
    setD(toDraft(student, defaultUniversity));
    setErrors({});
  }, [open, student, defaultUniversity]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const age = ageFrom(d.birthDate);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = studentInputSchema.safeParse({ ...d, universityId: d.universityId || null, gender: d.gender || null, studyStatus: d.studyStatus || null, term: d.term || null, birthDate: d.birthDate || null });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      return setErrors(next);
    }
    try {
      const saved = await save.mutateAsync({ id: student?.id, input: parsed.data });
      toast.success(student ? 'Đã lưu hồ sơ' : 'Đã thêm sinh viên', saved.fullName);
      onClose();
    } catch (err) {
      const a = toApiError(err);
      if (a.fields) setErrors(a.fields);
      toast.error('Không lưu được', a.message);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={student ? `Hồ sơ ${student.fullName}` : 'Thêm sinh viên'}
      description="Chỉ quản trị viên xem được. Họ và tên là bắt buộc, các mục khác điền khi có."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={save.isPending}>
            Huỷ
          </button>
          <button type="submit" form="stu-form" className={cn('btn btn-primary', save.isPending && 'is-loading')} disabled={save.isPending}>
            {student ? 'Lưu thay đổi' : 'Thêm sinh viên'}
          </button>
        </>
      }
    >
      <form id="stu-form" className="sheet-section stu-form" onSubmit={submit} noValidate>
        {student?.blacklisted && (
          <div className="stu-banner" role="note">
            <ShieldBan className="ic" />
            <div>
              <b>Đang trong blacklist</b>
              <p>{student.blacklistReason}</p>
              <small>
                {student.blacklistedBy ? `${student.blacklistedBy.name} · ` : ''}
                {student.blacklistedAt ? fmtRelative(student.blacklistedAt) : ''}
              </small>
            </div>
            <div className="stu-banner-acts">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onBlacklist(student)}>
                Sửa lý do
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUnlist(student)}>
                Gỡ
              </button>
            </div>
          </div>
        )}

        <h3 className="stu-h">
          <UserRound className="ic" />
          Thông tin cá nhân
        </h3>
        <div className="form-grid">
          <Field label="Họ và tên" htmlFor="sf-name" required error={errors.fullName} className="span-2">
            <input id="sf-name" className="input" maxLength={120} placeholder="Nguyễn Văn An" value={d.fullName} onChange={(e) => set('fullName', e.target.value)} />
          </Field>
          <Field label="Mã số sinh viên" htmlFor="sf-code" error={errors.studentCode}>
            <input id="sf-code" className="input stu-mono" maxLength={32} placeholder="CE181515" value={d.studentCode} onChange={(e) => set('studentCode', e.target.value.toUpperCase())} />
          </Field>
          <Field label="Trường" htmlFor="sf-uni" error={errors.universityId}>
            <select id="sf-uni" className="select" value={d.universityId} onChange={(e) => set('universityId', e.target.value)}>
              <option value="">Không ghi</option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} · {u.nameVi}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ngày sinh" htmlFor="sf-birth" error={errors.birthDate} hint={age != null ? `${age} tuổi.` : undefined}>
            <input id="sf-birth" className="input" type="date" min="1900-01-01" max={new Date().toISOString().slice(0, 10)} value={d.birthDate} onChange={(e) => set('birthDate', e.target.value)} />
          </Field>
          <div className="field">
            <span className="label">Giới tính</span>
            <div className="seg stu-seg" role="radiogroup" aria-label="Giới tính">
              {(['', ...STUDENT_GENDERS] as const).map((g) => (
                <button key={g || 'none'} type="button" role="radio" aria-checked={d.gender === g} aria-pressed={d.gender === g} onClick={() => set('gender', g)}>
                  {g ? STUDENT_GENDER_LABELS[g] : 'Không ghi'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <h3 className="stu-h">
          <Mail className="ic" />
          Liên hệ
        </h3>
        <div className="form-grid">
          <Field label="Email" htmlFor="sf-email" error={errors.email}>
            <input id="sf-email" className="input" type="email" inputMode="email" maxLength={160} placeholder="an.nv@fpt.edu.vn" value={d.email} onChange={(e) => set('email', e.target.value)} />
          </Field>
          <Field label="Số điện thoại" htmlFor="sf-phone" error={errors.phone}>
            <input id="sf-phone" className="input" type="tel" inputMode="tel" maxLength={32} placeholder="0912 345 678" value={d.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
        </div>
        {student?.account && (
          <p className="stu-acc-note">
            <Link2 className="ic" />
            Trùng với tài khoản Kaned{' '}
            <Link to={`/admin/users/${student.account.id}`} onClick={onClose}>
              {student.account.name} ({student.account.email})
            </Link>
          </p>
        )}

        <h3 className="stu-h">
          <GraduationCap className="ic" />
          Học tập gần nhất
        </h3>
        <div className="stu-status" role="radiogroup" aria-label="Tình trạng học tập">
          {STUDY_STATUSES.map((x) => (
            <button key={x} type="button" role="radio" aria-checked={d.studyStatus === x} className={cn('stu-chip', `tone-${STATUS_TONE[x]}`, d.studyStatus === x && 'is-on')} onClick={() => set('studyStatus', d.studyStatus === x ? '' : x)}>
              {STUDY_STATUS_LABELS[x]}
            </button>
          ))}
        </div>
        <Field label="Kỳ" htmlFor="sf-term" error={errors.term} hint={`Kỳ gần nhất sinh viên học, từ 1 đến ${STUDENT_MAX_TERM}.`}>
          <div className="stu-term">
            <button type="button" className="icon-btn" aria-label="Giảm kỳ" onClick={() => set('term', String(Math.max(1, (Number(d.term) || 1) - 1)))}>
              −
            </button>
            <input id="sf-term" className="input" type="number" inputMode="numeric" min={1} max={STUDENT_MAX_TERM} placeholder="—" value={d.term} onChange={(e) => set('term', e.target.value)} />
            <button type="button" className="icon-btn" aria-label="Tăng kỳ" onClick={() => set('term', String(Math.min(STUDENT_MAX_TERM, (Number(d.term) || 0) + 1)))}>
              +
            </button>
          </div>
        </Field>

        <Field label="Thông tin thêm" htmlFor="sf-note" error={errors.note} hint="Lớp, CLB, hoàn cảnh, ghi chú khi làm việc với sinh viên…">
          <textarea id="sf-note" className="textarea" rows={4} maxLength={2000} value={d.note} onChange={(e) => set('note', e.target.value)} />
        </Field>

        {student && !student.blacklisted && (
          <button type="button" className="btn btn-secondary stu-ban-btn" onClick={() => onBlacklist(student)}>
            <ShieldBan className="ic" />
            Đưa vào blacklist…
          </button>
        )}
      </form>
    </Sheet>
  );
}

function BlacklistDialog({ student, onClose }: { student: StudentDto | null; onClose: () => void }) {
  const toast = useToast();
  const ban = useBlacklistStudent();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (student) {
      setReason(student.blacklistReason ?? '');
      setError('');
    }
  }, [student]);
  const editing = Boolean(student?.blacklisted);
  const submit = async () => {
    if (!student) return;
    const parsed = studentBlacklistSchema.safeParse({ blacklisted: true, reason });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Nhập lý do.');
    try {
      await ban.mutateAsync({ id: student.id, input: parsed.data });
      toast.success(editing ? 'Đã sửa lý do' : 'Đã đưa vào blacklist', student.fullName);
      onClose();
    } catch (e) {
      const a = toApiError(e);
      setError(a.fields?.reason ?? a.message);
    }
  };
  return (
    <Dialog
      open={Boolean(student)}
      onClose={() => !ban.isPending && onClose()}
      icon={ShieldBan}
      tone="danger"
      size="md"
      title={editing ? `Sửa lý do blacklist · ${student?.fullName ?? ''}` : `Đưa ${student?.fullName ?? ''} vào blacklist?`}
      description="Chỉ là đánh dấu trong hồ sơ, không khoá tài khoản Kaned. Lý do chỉ quản trị viên thấy."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={ban.isPending}>
            Huỷ
          </button>
          <button type="button" className={cn('btn btn-danger', ban.isPending && 'is-loading')} disabled={ban.isPending} onClick={() => void submit()}>
            {editing ? 'Lưu lý do' : 'Đưa vào blacklist'}
          </button>
        </>
      }
    >
      <div className={cn('field', error && 'invalid')}>
        <label className="label" htmlFor="bl-reason">
          Lý do <span className="req">*</span>
        </label>
        <textarea
          id="bl-reason"
          className="textarea"
          rows={4}
          maxLength={500}
          placeholder="Ví dụ: chia sẻ đề thi trái phép, gian lận, quấy rối…"
          value={reason}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'bl-err' : undefined}
          onChange={(e) => (setReason(e.target.value), setError(''))}
        />
        <div className="stu-count">{reason.trim().length}/500</div>
        {error && (
          <p className="field-error" id="bl-err" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
