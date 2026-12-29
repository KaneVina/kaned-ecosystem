import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Ban, CalendarDays, CheckCircle2, ClipboardPaste, Copy, Download, ExternalLink, Github, GraduationCap, IdCard, Link2, Mail, MailWarning, MapPin, Pencil, Phone, Plus, School, SearchX, ShieldBan, ShieldCheck, StickyNote, Trash2, UserRound, UsersRound, X as XIcon, type LucideIcon } from 'lucide-react';
import {
  STUDENT_GENDERS,
  STUDENT_GENDER_LABELS,
  STUDENT_MAX_TERM,
  STUDY_STATUSES,
  STUDY_STATUS_LABELS,
  STUDENT_IMPORT_MAX,
  ageFrom,
  parseStudentSheet,
  studentTemplateText,
  studentBlacklistSchema,
  studentInputSchema,
  studyLine,
  type StudentAccountVia,
  type StudentDto,
  type StudentImportResult,
  type StudentGender,
  type StudyStatus,
} from '@kaned/shared';
import { Field } from '@/components/ui/Field';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtDateTime, fmtInt, fmtRelative } from '@/lib/format';
import { useOnChange, usePageParams } from '@/lib/usePageParams';
import { useBlacklistStudent, useDeleteStudent, useImportStudents, useSaveStudent, useStudentCodeHits, useStudentStats, useStudents, useUniversitiesAdmin } from './api';
import { ActionMenu, AdminHead, ConfirmDialog, CopyButton, Dialog, EmptyBlock, EmptyRow, FilterBar, Pager, SearchBox, Sheet, StatCard, TableSkeleton, useDebounced, type ConfirmState } from './ui';
import { useAdminCrumbs } from './AdminShell';
import { Picker } from '@/components/ui/Picker';

const SIZES = [25, 50, 100] as const;
type List = '' | 'only' | 'clean';
type AccountFilter = '' | 'has' | 'none' | 'multi' | 'shared';
const VIA_LABELS: Record<StudentAccountVia, string> = { email: 'Cùng email', code: 'Cùng MSSV', secondary: 'Cùng email phụ' };

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w))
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
  const [gender, setGender] = useState<StudentGender | ''>('');
  const [missing, setMissing] = useState<'' | 'school' | 'email' | 'phone'>('');
  const [cohort, setCohort] = useState('');
  const [account, setAccount] = useState<AccountFilter>('');
  const { page, size, setPage, setSize } = usePageParams('admin-students', SIZES, 25);
  const dq = useDebounced(q);
  const { data, isLoading, isError, refetch } = useStudents({ q: dq || undefined, universityId: uni || undefined, status: status || undefined, list: list || undefined, gender: gender || undefined, missing: missing || undefined, cohort: cohort || undefined, account: account || undefined, page, pageSize: size });
  const stats = useStudentStats(uni || undefined);
  const remove = useDeleteStudent();
  const unlist = useBlacklistStudent();
  const [editing, setEditing] = useState<StudentDto | null>(null);
  // Pressing a row opens the record to read; it turns into a form only from "Sửa hồ sơ".
  const [startEdit, setStartEdit] = useState(false);
  const openRecord = (st: StudentDto, edit = false) => (setStartEdit(edit), setEditing(st));
  const [creating, setCreating] = useState(false);
  const [banning, setBanning] = useState<StudentDto | null>(null);
  const [importing, setImporting] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  useAdminCrumbs([{ label: 'Sinh viên' }]);
  useOnChange(() => setPage(1), [dq, uni, status, list, gender, missing, cohort, account]);
  const filtered = Boolean(dq || uni || status || list || gender || missing || cohort || account);
  const clear = () => (setQ(''), setUni(''), setStatus(''), setList(''), setGender(''), setMissing(''), setCohort(''), setAccount(''));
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
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setImporting(true)}>
              <ClipboardPaste className="ic" />
              Dán danh sách
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
              <Plus className="ic" />
              Thêm sinh viên
            </button>
          </>
        }
      />
      <div className="adm-stats stu-stats">
        <StatCard icon={UsersRound} label="Tổng hồ sơ" value={s?.total} sub="Bấm để xem tất cả" onClick={clear} active={!filtered} />
        <StatCard icon={GraduationCap} label="Đang học" value={s?.byStatus.STUDYING} sub={s && `${fmtInt(s.byStatus.RESERVED)} bảo lưu, ${fmtInt(s.byStatus.GRADUATED)} tốt nghiệp`} onClick={() => setStatus(status === 'STUDYING' ? '' : 'STUDYING')} active={status === 'STUDYING'} />
        <StatCard icon={CalendarDays} label="Đình chỉ / thôi học" value={s ? s.byStatus.SUSPENDED + s.byStatus.DROPPED : undefined} sub={s && `${fmtInt(s.byStatus.SUSPENDED)} đình chỉ, ${fmtInt(s.byStatus.DROPPED)} thôi học`} />
        <StatCard icon={Link2} label="Có tài khoản Kaned" value={s?.withAccount} sub={s && `${fmtInt(s.total - s.withAccount)} chưa có tài khoản`} onClick={() => setAccount(account === 'has' ? '' : 'has')} active={account === 'has'} />
        <StatCard icon={MailWarning} label="Trùng email" value={s?.sharedEmail} sub={s && (s.multiAccount ? `${fmtInt(s.multiAccount)} người có 2 tài khoản` : 'Một email, nhiều hồ sơ')} onClick={() => setAccount(account === 'shared' ? '' : 'shared')} active={account === 'shared'} />
        <StatCard icon={ShieldBan} label="Blacklist" value={s?.blacklisted} attention={Boolean(s?.blacklisted)} sub={s?.blacklisted ? 'Bấm để xem danh sách' : 'Chưa có ai'} onClick={() => setList(list === 'only' ? '' : 'only')} active={list === 'only'} />
      </div>
      <section className="adm-panel">
        <FilterBar className="stu-filters" active={[uni, status, cohort, gender, missing, account, list].filter(Boolean).length} search={<SearchBox value={q} onChange={setQ} placeholder="Tìm tên, MSSV, email, số điện thoại…" />}>
          <Picker className={cn('select', uni && 'is-on')} style={{ maxWidth: 240 }} value={uni} onChange={(e) => setUni(e.target.value)} aria-label="Lọc theo trường">
            <option value="">Tất cả trường</option>
            {universities.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code}, {u.nameVi}
              </option>
            ))}
          </Picker>
          <Picker className={cn('select', status && 'is-on')} style={{ maxWidth: 190 }} value={status} onChange={(e) => setStatus(e.target.value as StudyStatus | '')} aria-label="Lọc theo tình trạng học tập">
            <option value="">Mọi tình trạng</option>
            {STUDY_STATUSES.map((x) => (
              <option key={x} value={x}>
                {STUDY_STATUS_LABELS[x]}
              </option>
            ))}
          </Picker>
          <Picker className={cn('select', cohort && 'is-on')} style={{ maxWidth: 150 }} value={cohort} onChange={(e) => setCohort(e.target.value)} aria-label="Lọc theo khoá">
            <option value="">Mọi khoá</option>
            {(s?.cohorts ?? []).map((c) => (
              <option key={c.cohort} value={c.cohort}>
                K{c.cohort} ({fmtInt(c.n)})
              </option>
            ))}
          </Picker>
          <Picker className={cn('select', gender && 'is-on')} style={{ maxWidth: 150 }} value={gender} onChange={(e) => setGender(e.target.value as StudentGender | '')} aria-label="Lọc theo giới tính">
            <option value="">Mọi giới tính</option>
            {STUDENT_GENDERS.map((g) => (
              <option key={g} value={g}>
                {STUDENT_GENDER_LABELS[g]}
              </option>
            ))}
          </Picker>
          <Picker className={cn('select', missing && 'is-on')} style={{ maxWidth: 200 }} value={missing} onChange={(e) => setMissing(e.target.value as typeof missing)} aria-label="Lọc hồ sơ còn thiếu">
            <option value="">Đủ hay thiếu đều được</option>
            <option value="school">Chưa có trường</option>
            <option value="email">Chưa có email</option>
            <option value="phone">Chưa có số điện thoại</option>
          </Picker>
          {filtered && (
            <button type="button" className="btn btn-secondary btn-sm stu-clear" onClick={clear} title="Bỏ mọi bộ lọc" aria-label="Bỏ mọi bộ lọc">
              <XIcon className="ic" />
              <span>Bỏ lọc</span>
            </button>
          )}
        </FilterBar>
        <div className="adm-toolbar stu-quick">
          <div className="stu-pick">
            <span id="stu-f-acc">Tài khoản</span>
            <div className="seg" role="group" aria-labelledby="stu-f-acc">
              {(
                [
                  ['', 'Tất cả', undefined, undefined],
                  ['has', 'Có trên Kaned', s?.withAccount, 'Hồ sơ có tài khoản Kaned: cùng email, cùng email phụ hoặc cùng MSSV'],
                  ['none', 'Chưa có', undefined, 'Hồ sơ chưa có tài khoản Kaned nào'],
                  ['shared', 'Trùng email', s?.sharedEmail, 'Một email nằm trên hai hồ sơ trở lên'],
                  ['multi', '2 tài khoản', s?.multiAccount, 'Một người có từ hai tài khoản Kaned'],
                ] as const
              ).map(([k, l, n, hint]) => (
                <button key={k || 'all'} type="button" aria-pressed={account === k} onClick={() => setAccount(k)} title={hint}>
                  {l}
                  {n !== undefined && <em>{fmtInt(n)}</em>}
                </button>
              ))}
            </div>
          </div>
          <div className="stu-pick">
            <span id="stu-f-list">Blacklist</span>
            <div className="seg" role="group" aria-labelledby="stu-f-list">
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
        </div>
        <div className="adm-table-wrap">
          <table className="adm-table is-clickable stu-table">
            <thead>
              <tr>
                <th>Sinh viên</th>
                <th>Liên hệ</th>
                <th>Học tập gần nhất</th>
                <th>Ghi chú</th>
                <th>Cập nhật</th>
                <th className="w-menu" aria-label="Thao tác" />
              </tr>
            </thead>
            {isLoading ? (
              <TableSkeleton cols={6} rows={5} />
            ) : isError ? (
              <EmptyRow cols={6}>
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
              <EmptyRow cols={6}>
                {filtered ? (
                  <EmptyBlock icon={SearchX} title="Không có sinh viên khớp" text="Thử từ khoá khác hoặc bỏ bớt bộ lọc." />
                ) : (
                  <EmptyBlock
                    icon={IdCard}
                    title="Chưa có hồ sơ sinh viên nào"
                    text="Thêm từng người, hoặc dán cả danh sách (tải file mẫu, đưa AI tạo danh sách rồi dán vào)."
                    action={
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => setImporting(true)}>
                        <ClipboardPaste className="ic" />
                        Dán danh sách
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
                    <tr key={st.id} className={cn(st.blacklisted && 'is-black')} onClick={() => openRecord(st)}>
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
                            <span className="cell-sub stu-facts">
                              {st.studentCode ? <b>{st.studentCode}</b> : <span>Chưa có MSSV</span>}
                              {st.university && <span>{st.university.code}</span>}
                              {st.gender && <span>{STUDENT_GENDER_LABELS[st.gender]}</span>}
                              {age != null && <span>{age} tuổi</span>}
                              {st.hometown && <span>{st.hometown}</span>}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="stu-contact">
                        <span className="stu-mail">
                          <span className="cell-title" style={{ fontWeight: 500 }} title={st.email ?? undefined}>
                            {st.email ?? '—'}
                          </span>
                          {st.email && (
                            <CopyButton value={st.email} label="email" />
                          )}
                        </span>
                        <span className="cell-sub">
                          {st.phone ?? 'Chưa có SĐT'}
                          {st.links.length > 0 && (
                            <span className="stu-linkicons">
                              {st.links.map((l) => (
                                <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer nofollow" title={l.label ?? l.url} aria-label={l.label ?? l.url} onClick={(e) => e.stopPropagation()}>
                                  {/github\.com/i.test(l.url) ? <Github className="ic" /> : <ExternalLink className="ic" />}
                                </a>
                              ))}
                            </span>
                          )}
                        </span>
                        {(st.accounts.length > 0 || st.sameEmail.length > 0) && (
                          <span className="stu-tags">
                            {st.accounts.map((a, i) => (
                              <Link key={a.id} to={`/admin/users/${a.id}`} className="stu-tag" title={`${a.name} (${a.email}). ${VIA_LABELS[a.via]}`} onClick={(e) => e.stopPropagation()}>
                                <Link2 className="ic" />
                                Tài khoản Kaned{st.accounts.length > 1 ? ` ${i + 1}` : ''}
                              </Link>
                            ))}
                            {st.sameEmail.length > 0 && (
                              <button
                                type="button"
                                className="stu-tag is-warn"
                                title={`Cùng email với ${st.sameEmail.map((x) => (x.studentCode ? `${x.fullName} (${x.studentCode})` : x.fullName)).join(', ')}. Bấm để xem cạnh nhau`}
                                onClick={(e) => (e.stopPropagation(), clear(), setQ(st.email!))}
                              >
                                <MailWarning className="ic" />
                                Trùng email với {st.sameEmail.length === 1 ? (st.sameEmail[0]!.studentCode ?? st.sameEmail[0]!.fullName) : `${st.sameEmail.length} hồ sơ`}
                              </button>
                            )}
                          </span>
                        )}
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
                      <td className="w-date" title={`Cập nhật lúc ${fmtDateTime(st.updatedAt)}`}>
                        {fmtRelative(st.updatedAt)}
                      </td>
                      <td className="w-menu" onClick={(e) => e.stopPropagation()}>
                        <ActionMenu
                          label={`Thao tác cho ${st.fullName}`}
                          items={[
                            { label: 'Xem hồ sơ', icon: IdCard, onSelect: () => openRecord(st) },
                            { label: 'Sửa hồ sơ', icon: Pencil, onSelect: () => openRecord(st, true) },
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
        startEdit={startEdit}
        universities={universities}
        defaultUniversity={uni}
        onClose={() => (setCreating(false), setEditing(null))}
        onBlacklist={(st) => setBanning(st)}
        onUnlist={askUnlist}
      />
      <BlacklistDialog student={banning} onClose={() => setBanning(null)} />
      <ImportDialog open={importing} onClose={() => setImporting(false)} universities={universities} />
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
  hometown: string;
  links: Array<{ url: string; label: string }>;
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
  hometown: s?.hometown ?? '',
  links: (s?.links ?? []).map((l) => ({ url: l.url, label: l.label ?? '' })),
  studyStatus: s?.studyStatus ?? '',
  term: s?.term ? String(s.term) : '',
  note: s?.note ?? '',
});

function StudentForm({
  open,
  onClose,
  student,
  startEdit,
  universities,
  defaultUniversity,
  onBlacklist,
  onUnlist,
}: {
  open: boolean;
  onClose: () => void;
  student: StudentDto | null;
  startEdit: boolean;
  universities: Uni[];
  defaultUniversity: string;
  onBlacklist: (s: StudentDto) => void;
  onUnlist: (s: StudentDto) => void;
}) {
  const toast = useToast();
  const save = useSaveStudent();
  const [d, setD] = useState<Draft>(() => toDraft(null, defaultUniversity));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    if (!open) return;
    setD(toDraft(student, defaultUniversity));
    setErrors({});
    setEdit(!student || startEdit);
  }, [open, student, startEdit, defaultUniversity]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const age = ageFrom(d.birthDate);
  // A student code belongs to one record only: say so while typing, before saving.
  const code = useDebounced(d.studentCode.replace(/\s+/g, '').toUpperCase(), 350);
  const hits = useStudentCodeHits(open && edit && code ? [code] : []);
  const taken = (hits.data ?? []).find((h) => h.studentCode === code && h.id !== student?.id) ?? null;
  const codeError = errors.studentCode ?? (taken ? `MSSV này đã có hồ sơ: ${taken.fullName}. Mỗi MSSV chỉ một hồ sơ.` : undefined);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = studentInputSchema.safeParse({ ...d, universityId: d.universityId || null, gender: d.gender || null, studyStatus: d.studyStatus || null, term: d.term || null, birthDate: d.birthDate || null, links: d.links.filter((l) => l.url.trim()).map((l) => ({ url: /^https?:\/\//i.test(l.url.trim()) ? l.url.trim() : `https://${l.url.trim()}`, label: l.label || null })) });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      return setErrors(next);
    }
    if (taken) {
      toast.error('MSSV bị trùng', `${parsed.data.studentCode} đã có hồ sơ: ${taken.fullName}.`);
      document.getElementById('sf-code')?.focus();
      return;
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

  const banner = student?.blacklisted ? (
    <div className="stu-banner" role="note">
            <ShieldBan className="ic" />
            <div>
              <b>Đang trong blacklist</b>
              <p>{student.blacklistReason}</p>
              <small>
                {student.blacklistedBy ? `${student.blacklistedBy.name}, ` : ''}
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
  ) : null;
  const linkNotes = (
    <>
        {student?.accounts.map((a) => (
          <p key={a.id} className="stu-acc-note">
            <Link2 className="ic" />
            Tài khoản Kaned {VIA_LABELS[a.via].toLowerCase()}
            <Link to={`/admin/users/${a.id}`} onClick={onClose}>
              {a.name} ({a.email})
            </Link>
          </p>
        ))}
        {student && student.sameEmail.length > 0 && (
          <p className="stu-acc-note is-warn">
            <MailWarning className="ic" />
            Email này còn nằm trên hồ sơ {student.sameEmail.map((x) => (x.studentCode ? `${x.fullName} (${x.studentCode})` : x.fullName)).join(', ')}
          </p>
        )}
    </>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={student ? `Hồ sơ ${student.fullName}` : 'Thêm sinh viên'}
      description={student ? `Cập nhật lần cuối ${fmtRelative(student.updatedAt)} (${fmtDateTime(student.updatedAt)}). Chỉ quản trị viên xem được.` : 'Chỉ quản trị viên xem được. Họ và tên là bắt buộc, các mục khác điền khi có.'}
      footer={
        // Keyed, so "Sửa hồ sơ" never turns into the submit button under the same press.
        edit ? (
          <Fragment key="form">
            <button type="button" className="btn btn-secondary" onClick={() => (student && !startEdit ? (setD(toDraft(student, defaultUniversity)), setErrors({}), setEdit(false)) : onClose())} disabled={save.isPending}>
              Huỷ
            </button>
            <button key="save" type="submit" form="stu-form" className={cn('btn btn-primary', save.isPending && 'is-loading')} disabled={save.isPending || Boolean(taken)}>
              {student ? 'Lưu thay đổi' : 'Thêm sinh viên'}
            </button>
          </Fragment>
        ) : (
          <Fragment key="view">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Đóng
            </button>
            <button key="edit" type="button" className="btn btn-primary" onClick={() => setEdit(true)}>
              <Pencil className="ic" />
              Sửa hồ sơ
            </button>
          </Fragment>
        )
      }
    >
      {!edit && student ? (
        <StudentCard s={student} banner={banner} notes={linkNotes} onBlacklist={() => onBlacklist(student)} />
      ) : (
      <form id="stu-form" className="sheet-section stu-form" onSubmit={submit} noValidate>
        {banner}

        <h3 className="stu-h">
          <UserRound className="ic" />
          Thông tin cá nhân
        </h3>
        <div className="form-grid">
          <Field label="Họ và tên" htmlFor="sf-name" required error={errors.fullName} className="span-2">
            <input id="sf-name" className="input" maxLength={120} placeholder="Nguyễn Văn An" value={d.fullName} onChange={(e) => set('fullName', e.target.value)} />
          </Field>
          <Field label="Mã số sinh viên" htmlFor="sf-code" error={codeError} hint={!codeError && code && hits.isSuccess ? 'MSSV chưa có hồ sơ nào.' : undefined}>
            <input id="sf-code" className="input stu-mono" maxLength={32} placeholder="CE181515" value={d.studentCode} onChange={(e) => set('studentCode', e.target.value.toUpperCase())} />
          </Field>
          <Field label="Trường" htmlFor="sf-uni" error={errors.universityId}>
            <Picker id="sf-uni" className="select" value={d.universityId} onChange={(e) => set('universityId', e.target.value)}>
              <option value="">Không ghi</option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code}, {u.nameVi}
                </option>
              ))}
            </Picker>
          </Field>
          <Field label="Ngày sinh" htmlFor="sf-birth" error={errors.birthDate} hint={age != null ? `${age} tuổi.` : undefined}>
            <input id="sf-birth" className="input" type="date" min="1900-01-01" max={new Date().toISOString().slice(0, 10)} value={d.birthDate} onChange={(e) => set('birthDate', e.target.value)} />
          </Field>
          <Field label="Quê quán" htmlFor="sf-home" error={errors.hometown}>
            <input id="sf-home" className="input" maxLength={160} placeholder="Cần Thơ" value={d.hometown} onChange={(e) => set('hometown', e.target.value)} />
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
        {linkNotes}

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

        <div className="field">
          <span className="label">Liên kết</span>
          <div className="stu-links">
            {d.links.map((l, i) => (
              <div key={i} className="stu-link-row">
                <input className="input" aria-label={`Link ${i + 1}`} type="url" inputMode="url" placeholder="https://github.com/…" value={l.url} onChange={(e) => set('links', d.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                <input className="input stu-link-label" aria-label={`Tên link ${i + 1}`} placeholder="Tên (tuỳ chọn)" maxLength={60} value={l.label} onChange={(e) => set('links', d.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <button type="button" className="icon-btn" aria-label={`Xoá link ${i + 1}`} onClick={() => set('links', d.links.filter((_, j) => j !== i))}>
                  <XIcon className="ic" />
                </button>
              </div>
            ))}
            {d.links.length < 10 && (
              <button type="button" className="btn btn-secondary btn-sm stu-link-add" onClick={() => set('links', [...d.links, { url: '', label: '' }])}>
                <Plus className="ic" />
                Thêm link (GitHub, LinkedIn, portfolio…)
              </button>
            )}
          </div>
          {Object.entries(errors).find(([k]) => k.startsWith('links'))?.[1] && <p className="field-error">{Object.entries(errors).find(([k]) => k.startsWith('links'))?.[1]}</p>}
        </div>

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
      )}
    </Sheet>
  );
}

/** A record to read: every value has its own copy button, and nothing here can be changed by a stray press. */
function StudentCard({ s, banner, notes, onBlacklist }: { s: StudentDto; banner: ReactNode; notes: ReactNode; onBlacklist: () => void }) {
  const age = ageFrom(s.birthDate);
  const line = studyLine(s);
  const row = (Icon: LucideIcon, label: string, value: string | null | undefined, opts: { copy?: string; show?: ReactNode } = {}) => (
    <div className="stu-row">
      <dt>
        <Icon className="ic" />
        {label}
      </dt>
      <dd className={cn(!value && 'is-empty')}>
        <span>{value ? (opts.show ?? value) : 'Chưa có'}</span>
        {value && <CopyButton value={opts.copy ?? value} label={label.toLowerCase()} />}
      </dd>
    </div>
  );
  const birth = s.birthDate ? s.birthDate.split('-').reverse().join('/') : null;
  return (
    <div className="sheet-section stu-form">
      {banner}
      <h3 className="stu-h">
        <UserRound className="ic" />
        Thông tin cá nhân
      </h3>
      <dl className="stu-rows">
        {row(UserRound, 'Họ và tên', s.fullName)}
        {row(IdCard, 'Mã số sinh viên', s.studentCode, { show: <b className="stu-mono">{s.studentCode}</b> })}
        {row(School, 'Trường', s.university ? `${s.university.code}, ${s.university.nameVi}` : null, { copy: s.university?.nameVi })}
        {row(CalendarDays, 'Ngày sinh', birth, { show: `${birth}${age != null ? ` (${age} tuổi)` : ''}` })}
        {row(MapPin, 'Quê quán', s.hometown)}
        {row(UsersRound, 'Giới tính', s.gender ? STUDENT_GENDER_LABELS[s.gender] : null)}
      </dl>
      <h3 className="stu-h">
        <Mail className="ic" />
        Liên hệ
      </h3>
      <dl className="stu-rows">
        {row(Mail, 'Email', s.email)}
        {row(Phone, 'Số điện thoại', s.phone)}
        {s.links.map((l) => (
          <div key={l.url} className="stu-row">
            <dt>
              {/github\.com/i.test(l.url) ? <Github className="ic" /> : <ExternalLink className="ic" />}
              {l.label ?? 'Liên kết'}
            </dt>
            <dd>
              <a href={l.url} target="_blank" rel="noopener noreferrer nofollow">
                {l.url.replace(/^https?:\/\/(www\.)?/i, '')}
              </a>
              <CopyButton value={l.url} label="liên kết" />
            </dd>
          </div>
        ))}
      </dl>
      {notes}
      <h3 className="stu-h">
        <GraduationCap className="ic" />
        Học tập gần nhất
      </h3>
      <p className="stu-plain">{line ? <span className={cn('badge', `badge-${s.studyStatus ? STATUS_TONE[s.studyStatus] : 'gray'}`)}>{line}</span> : <span className="is-empty">Chưa cập nhật</span>}</p>
      {s.note && (
        <>
          <h3 className="stu-h">
            <StickyNote className="ic" />
            Thông tin thêm
          </h3>
          <div className="stu-plain stu-longnote">
            <p>{s.note}</p>
            <CopyButton value={s.note} label="thông tin thêm" />
          </div>
        </>
      )}
      {!s.blacklisted && (
        <button type="button" className="btn btn-secondary stu-ban-btn" onClick={onBlacklist}>
          <ShieldBan className="ic" />
          Đưa vào blacklist…
        </button>
      )}
    </div>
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

function ImportDialog({ open, onClose, universities }: { open: boolean; onClose: () => void; universities: Uni[] }) {
  const toast = useToast();
  const run = useImportStudents();
  const [text, setText] = useState('');
  const [result, setResult] = useState<StudentImportResult | null>(null);
  useEffect(() => {
    if (open) {
      setText('');
      setResult(null);
    }
  }, [open]);
  const parsed = useMemo(() => parseStudentSheet(text, universities), [text, universities]);
  const codes = useMemo(() => parsed.rows.map((r) => r.input.studentCode).filter((c): c is string => Boolean(c)), [parsed]);
  const hits = useStudentCodeHits(open && codes.length ? codes : []);
  const existing = useMemo(() => new Map((hits.data ?? []).map((h) => [h.studentCode, h.fullName])), [hits.data]);
  const fresh = parsed.rows.filter((r) => !r.input.studentCode || !existing.has(r.input.studentCode));
  const clash = parsed.rows.filter((r) => r.input.studentCode && existing.has(r.input.studentCode));
  const warned = parsed.rows.filter((r) => r.warnings.length);
  const removed = parsed.duplicates.length;
  const template = () => studentTemplateText(universities.map((u) => ({ code: u.code, nameVi: u.nameVi })));
  const download = () => {
    const url = URL.createObjectURL(new Blob(['\ufeff' + template()], { type: 'text/plain;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'mau-nhap-sinh-vien.txt' });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const copy = () =>
    navigator.clipboard.writeText(template()).then(
      () => toast.success('Đã chép lời dặn', 'Dán vào ChatGPT, Gemini hoặc Claude cùng dữ liệu sinh viên.'),
      () => toast.error('Không chép được', 'Hãy tải file mẫu thay vì chép.'),
    );

  const submit = async () => {
    if (!parsed.rows.length) return;
    try {
      const r = await run.mutateAsync({ rows: parsed.rows.map((x) => x.input) });
      const total = { ...r, skipped: [...parsed.duplicates.map((d) => ({ studentCode: d.studentCode, fullName: d.fullName, existing: `trùng dòng ${d.firstLine} trong danh sách` })), ...r.skipped] };
      setResult(total);
      toast.success(`Đã nhập ${fmtInt(r.created)} sinh viên`, [r.filled.length ? `bổ sung ô trống cho ${fmtInt(r.filled.length)} hồ sơ có sẵn` : '', total.skipped.length ? `tự bỏ ${fmtInt(total.skipped.length)} dòng trùng MSSV` : ''].filter(Boolean).join(', ') || 'Không có MSSV nào trùng.');
      if (total.skipped.length) toast.info(`Đã bỏ ${fmtInt(total.skipped.length)} dòng trùng MSSV`, total.skipped.slice(0, 3).map((x) => x.studentCode).join(', ') + (total.skipped.length > 3 ? '…' : ''));
    } catch (e) {
      toast.error('Không nhập được', toApiError(e).message);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => !run.isPending && onClose()}
      size="md"
      icon={ClipboardPaste}
      title={result ? 'Đã nhập danh sách' : 'Dán danh sách sinh viên'}
      description={result ? undefined : 'Tải file mẫu, gửi cho AI kèm dữ liệu sinh viên, rồi dán bảng AI trả về vào đây. Chép thẳng từ Excel cũng được.'}
      footer={
        result ? (
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Xong
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={run.isPending}>
              Huỷ
            </button>
            <button type="button" className={cn('btn btn-primary', run.isPending && 'is-loading')} disabled={!parsed.rows.length || run.isPending || hits.isFetching} onClick={() => void submit()}>
              Nhập {parsed.rows.length ? fmtInt(parsed.rows.length) : ''} dòng
            </button>
          </>
        )
      }
    >
      {result ? (
        <div className="stu-imp">
          <p className="stu-imp-ok">
            <CheckCircle2 className="ic" />
            Đã thêm <b>{fmtInt(result.created)}</b> hồ sơ mới.
          </p>
          {result.filled.length > 0 && (
            <div className="stu-imp-fill" role="status">
              <p>
                <CheckCircle2 className="ic" />
                Đã bổ sung ô còn trống cho <b>{fmtInt(result.filled.length)}</b> hồ sơ có sẵn (không ghi đè thông tin cũ):
              </p>
              <ul>
                {result.filled.slice(0, 50).map((x) => (
                  <li key={x.studentCode}>
                    <b>{x.studentCode}</b> {x.fullName} <span>· thêm {x.fields.join(', ')}</span>
                  </li>
                ))}
                {result.filled.length > 50 && <li>… và {fmtInt(result.filled.length - 50)} hồ sơ khác</li>}
              </ul>
            </div>
          )}
          {result.skipped.length > 0 && (
            <div className="stu-imp-warn" role="status">
              <p>
                <AlertTriangle className="ic" />
                Đã tự bỏ <b>{fmtInt(result.skipped.length)}</b> dòng trùng MSSV (trùng trong danh sách, hoặc hồ sơ có sẵn đã đủ các ô đó):
              </p>
              <ul>
                {result.skipped.slice(0, 50).map((x, i) => (
                  <li key={`${x.studentCode}-${i}`}>
                    <b>{x.studentCode}</b> {x.fullName} <span>· {x.existing.startsWith('trùng') || x.existing.startsWith('dòng') || x.existing.startsWith('vừa') ? x.existing : `đã có hồ sơ: ${x.existing}`}</span>
                  </li>
                ))}
                {result.skipped.length > 50 && <li>… và {fmtInt(result.skipped.length - 50)} dòng khác</li>}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="stu-imp">
          <ol className="stu-steps">
            <li>
              <span>1</span>
              <div>
                <b>Lấy file mẫu có sẵn lời dặn cho AI</b>
                <div className="stu-steps-acts">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={download}>
                    <Download className="ic" />
                    Tải file mẫu
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copy()}>
                    <Copy className="ic" />
                    Chép lời dặn
                  </button>
                </div>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <b>Gửi file mẫu và dữ liệu sinh viên cho AI</b>
                <small>Ảnh chụp danh sách, file Excel, PDF… AI trả về một bảng đúng mẫu.</small>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <b>Chép cả bảng AI trả về và dán vào ô dưới</b>
                <small>MSSV đã có hồ sơ: chỉ điền thêm ô còn trống, không ghi đè. MSSV lặp trong danh sách: tự bỏ và báo lại.</small>
              </div>
            </li>
          </ol>
          <textarea
            className="textarea stu-paste"
            rows={8}
            spellCheck={false}
            placeholder={'| MSSV | Họ và tên | Email | Số điện thoại | Ngày sinh | Giới tính | Trường | Tình trạng | Kỳ | Thông tin thêm |\n|---|---|---|---|---|---|---|---|---|---|\n| CE181515 | Nguyễn Văn An | annv@fpt.edu.vn | 0912345678 | 2004-03-12 | Nam | FPTU | Đang học | 5 | Lớp SE1801 |'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Danh sách sinh viên"
          />
          {text.trim() && (
            <div className="stu-imp-sum" aria-live="polite">
              <span className="is-ok">
                <CheckCircle2 className="ic" />
                {fmtInt(fresh.length)} sẽ được nhập
              </span>
              {removed > 0 && (
                <span className="is-warn">
                  <AlertTriangle className="ic" />
                  {fmtInt(removed)} lặp MSSV, tự bỏ
                </span>
              )}
              {clash.length > 0 && <span className="is-note">{fmtInt(clash.length)} đã có hồ sơ, chỉ bổ sung ô trống</span>}
              {parsed.errors.length > 0 && <span className="is-bad">{fmtInt(parsed.errors.length)} dòng lỗi</span>}
              {warned.length > 0 && <span className="is-note">{fmtInt(warned.length)} dòng có ô bị bỏ trống</span>}
              {parsed.rows.length > STUDENT_IMPORT_MAX && <span className="is-bad">Tối đa {fmtInt(STUDENT_IMPORT_MAX)} dòng một lần</span>}
            </div>
          )}
          {(parsed.duplicates.length > 0 || clash.length > 0 || parsed.errors.length > 0 || warned.length > 0) && (
            <ul className="stu-imp-list">
              {parsed.duplicates.slice(0, 8).map((x) => (
                <li key={`d${x.line}`} className="is-warn">
                  Dòng {x.line}: <b>{x.studentCode}</b> trùng dòng {x.firstLine}, sẽ bỏ.
                </li>
              ))}
              {clash.slice(0, 8).map((x) => (
                <li key={`c${x.line}`} className="is-warn">
                  Dòng {x.line}: <b>{x.input.studentCode}</b> đã có hồ sơ ({existing.get(x.input.studentCode!)}), chỉ điền thêm ô hồ sơ đó còn trống.
                </li>
              ))}
              {parsed.errors.slice(0, 5).map((x) => (
                <li key={x} className="is-bad">
                  {x}
                </li>
              ))}
              {warned.slice(0, 5).map((x) => (
                <li key={`w${x.line}`} className="is-note">
                  Dòng {x.line} ({x.input.fullName}): không đọc được {x.warnings.join(', ')}, để trống.
                </li>
              ))}
            </ul>
          )}
          {fresh.length > 0 && (
            <div className="stu-preview">
              <table>
                <thead>
                  <tr>
                    <th>MSSV</th>
                    <th>Họ và tên</th>
                    <th>Trường</th>
                    <th>Học tập</th>
                  </tr>
                </thead>
                <tbody>
                  {fresh.slice(0, 6).map((r) => (
                    <tr key={r.line}>
                      <td>{r.input.studentCode ?? '—'}</td>
                      <td>{r.input.fullName}</td>
                      <td>{universities.find((u) => u.id === r.input.universityId)?.code ?? '—'}</td>
                      <td>{studyLine(r.input) ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {fresh.length > 6 && <p>… và {fmtInt(fresh.length - 6)} sinh viên khác</p>}
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
