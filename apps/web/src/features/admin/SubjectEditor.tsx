import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Trash2, Award, BookOpen, CalendarDays, CalendarX2, ClipboardList, Flame, Info, ListChecks, PieChart, Route as RouteIcon, Shuffle, X } from 'lucide-react';
import {
  assessmentItemSchema,
  describeRequirement,
  linkedSchemeItem,
  passCriterionSchema,
  requirementSchema,
  subjectInputSchema,
  type AssessmentItem,
  type PassCriterion,
  type Requirement,
} from '@kaned/shared';
import { Field } from '@/components/ui/Field';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useCurriculumAdmin, useFacultiesAdmin, useRemoveFromCurriculum, useSaveSubject, useSubjectAdmin, useUniversitiesAdmin, useUpdateCurriculum } from './api';
import { ConfirmDialog, Sheet, type ConfirmState } from './ui';
import { RequirementList, type CodeOption } from './RequirementEditor';
import { PassCriteriaEditor } from './PassCriteriaEditor';
import { AssessmentEditor } from './AssessmentEditor';
import { TimetableAdmin } from './timetable/TimetableAdmin';

const DIFF = ['Chưa rõ', 'Dễ', 'Vừa', 'Khá khó', 'Khó', 'Rất khó'];
const SECTIONS = [
  { id: 'info', label: 'Thông tin chung', icon: Info },
  { id: 'traits', label: 'Đặc điểm', icon: Flame },
  { id: 'programme', label: 'Trong chương trình', icon: RouteIcon },
  { id: 'scores', label: 'Điểm & qua môn', icon: PieChart },
  { id: 'timetable', label: 'Thời khoá biểu', icon: CalendarDays },
  { id: 'syllabus', label: 'Đề cương', icon: BookOpen },
] as const;

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

interface Draft {
  universityId: string;
  facultyId: string;
  code: string;
  credits: string;
  nameVi: string;
  name: string;
  difficulty: number;
  coursera: '' | 'required' | 'bonus';
  courseraUrl: string;
  hardPass: boolean;
  block3Rare: boolean;
  description: string;
  topics: string;
  outcomes: string;
  assessment: string;
}
interface Entry {
  termNo: string;
  isRequired: boolean;
  choiceGroup: string;
  alternatives: string[];
  requirements: Requirement[];
}

/**
 * One editor for everything about a subject: who it is, how hard it is and
 * whether it needs Coursera, where it sits in a programme (term, alternatives,
 * what it requires), how it is scored and passed, and its syllabus. Opened
 * from the subject list, the subject page and the programme board alike.
 */
export function SubjectEditor({
  open,
  onClose,
  subjectId,
  universityId,
  majorId: initialMajor,
}: {
  open: boolean;
  onClose: () => void;
  /** Editing this subject; leave out to create one. */
  subjectId?: string | null;
  universityId?: string;
  /** Opened from this programme: its section edits that programme's entry. */
  majorId?: string;
}) {
  const toast = useToast();
  const { data: subject } = useSubjectAdmin(open && subjectId ? subjectId : undefined);
  const { data: universities = [] } = useUniversitiesAdmin();
  const saveSubject = useSaveSubject();
  const saveEntry = useUpdateCurriculum();
  const remove = useRemoveFromCurriculum();
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const editing = Boolean(subjectId);

  const [d, setD] = useState<Draft | null>(null);
  const [crit, setCrit] = useState<PassCriterion[]>([]);
  const [scheme, setScheme] = useState<AssessmentItem[]>([]);
  const [majorId, setMajorId] = useState<string | undefined>(initialMajor);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [altText, setAltText] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [active, setActive] = useState<string>('info');
  const body = useRef<HTMLDivElement>(null);

  const { data: faculties = [] } = useFacultiesAdmin(d?.universityId || undefined);
  const { data: curriculum } = useCurriculumAdmin(open && editing ? majorId : undefined);
  const row = curriculum?.subjects.find((s) => s.id === subjectId);
  const termCount = (curriculum?.major as { termCount?: number } | undefined)?.termCount ?? 9;
  const passMark = curriculum?.major.passMark ?? 5;
  const options = useMemo<CodeOption[]>(() => (curriculum?.subjects ?? []).filter((s) => s.id !== subjectId).map((s) => ({ code: s.code, name: s.nameVi })), [curriculum, subjectId]);

  // Load the subject (or a blank one) when the editor opens.
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setActive('info');
    setMajorId(initialMajor);
    if (!editing) {
      setD({ universityId: universityId ?? '', facultyId: '', code: '', credits: '3', nameVi: '', name: '', difficulty: 0, coursera: '', courseraUrl: '', hardPass: false, block3Rare: false, description: '', topics: '', outcomes: '', assessment: '' });
      setCrit([]);
      setScheme([]);
      return;
    }
    setD(null);
  }, [open, editing, universityId, initialMajor]);

  useEffect(() => {
    if (!open || !subject || d) return;
    setD({
      universityId: subject.universityId,
      facultyId: subject.facultyId ?? '',
      code: subject.code,
      credits: String(subject.credits),
      nameVi: subject.nameVi,
      name: subject.name,
      difficulty: subject.difficulty ?? 0,
      coursera: subject.coursera ?? '',
      courseraUrl: subject.courseraUrl ?? '',
      hardPass: Boolean(subject.hardPass),
      block3Rare: Boolean(subject.block3Rare),
      description: subject.description ?? '',
      topics: subject.topics.join('\n'),
      outcomes: subject.outcomes.join('\n'),
      assessment: subject.assessment ?? '',
    });
    setCrit(structuredClone(subject.passCriteria ?? []));
    setScheme(structuredClone(subject.assessmentScheme ?? []));
    if (!initialMajor && subject.programmes[0]) setMajorId(subject.programmes[0].majorId);
  }, [open, subject, d, initialMajor]);

  // The programme entry follows the chosen programme.
  useEffect(() => {
    if (!row) return setEntry(null);
    setEntry({
      termNo: row.termNo ? String(row.termNo) : '',
      isRequired: row.isRequired,
      choiceGroup: row.choiceGroup ?? '',
      alternatives: [...(row.alternatives ?? [])],
      requirements: structuredClone(row.requirements),
    });
  }, [row]);

  // Pass rules the assessment table already carries, and pass columns that only repeat a table column.
  const fromScheme = scheme
    .filter((i) => i.completion && i.completion !== 'none')
    .map((i) => `${i.name} ${i.completion === 'min' ? `≥ ${i.min ?? 0}` : '> 0'}${i.retake ? ' (thi lại được)' : ''}`);
  const dupes = crit
    .filter((c): c is Extract<PassCriterion, { kind: 'component' }> => c.kind === 'component' && !c.parts?.length)
    .map((c) => ({ c, item: linkedSchemeItem(c.label, scheme) }))
    .filter((x): x is { c: Extract<PassCriterion, { kind: 'component' }>; item: AssessmentItem } => Boolean(x.item));
  /** Moves "PE ≥ 4"-style pass columns into the matching table column's completion rule. */
  const mergeDupes = () => {
    const byItem = new Map(dupes.map((x) => [x.item.id, x.c]));
    setScheme((list) =>
      list.map((i) => {
        const c = byItem.get(i.id);
        if (!c) return i;
        const extras = [...new Set([...(i.extras ?? []), ...(c.extras ?? [])])].slice(0, 6);
        const base = { ...i, retake: Boolean(i.retake || c.retake), extras: extras.length ? extras : undefined };
        // "PE ≥ 0" adds no floor: keep the column's own rule.
        if (c.min <= 0) return base;
        const min = i.completion === 'min' ? Math.max(i.min ?? 0, c.min) : c.min;
        return { ...base, completion: 'min' as const, min };
      }),
    );
    const drop = new Set(dupes.map((x) => x.c.id));
    setCrit((list) => list.filter((c) => !drop.has(c.id)));
    toast.success('Đã gộp', `${dupes.map((x) => x.c.label).join(', ')} giờ nằm trong cơ cấu điểm. Bấm Lưu để giữ thay đổi.`);
  };

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => (x ? { ...x, [k]: v } : x));
  const go = (id: string) => {
    setActive(id);
    body.current?.querySelector(`#se-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  // Highlight the section being read.
  useEffect(() => {
    const root = body.current?.querySelector('.se-main') as HTMLElement | null;
    if (!root || !open) return;
    const onScroll = () => {
      const tops = SECTIONS.map((s) => [s.id, (root.querySelector(`#se-${s.id}`) as HTMLElement | null)?.getBoundingClientRect().top ?? 1e9] as const);
      const rootTop = root.getBoundingClientRect().top;
      const current = [...tops].reverse().find(([, t]) => t - rootTop < 120);
      if (current) setActive(current[0]);
    };
    root.addEventListener('scroll', onScroll, { passive: true });
    return () => root.removeEventListener('scroll', onScroll);
  }, [open, d]);

  const addAlt = (raw: string) => {
    const codes = raw.split(/[\s,;/]+/).map((c) => c.trim()).filter(Boolean);
    if (!codes.length || !entry) return;
    setEntry({ ...entry, alternatives: [...new Set([...entry.alternatives, ...codes])].slice(0, 12) });
    setAltText('');
  };

  const submit = async () => {
    if (!d) return;
    const input = {
      universityId: d.universityId,
      facultyId: d.facultyId,
      code: d.code,
      credits: d.credits,
      nameVi: d.nameVi,
      name: d.name,
      difficulty: d.difficulty || null,
      coursera: d.coursera || null,
      courseraUrl: d.coursera ? d.courseraUrl.trim() || null : null,
      hardPass: d.hardPass,
      block3Rare: d.block3Rare,
      description: d.description,
      assessment: d.assessment,
      topics: lines(d.topics),
      outcomes: lines(d.outcomes),
      passCriteria: crit,
      assessmentScheme: scheme,
    };
    const parsed = subjectInputSchema.safeParse(input);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) {
        const key = String(i.path[0]);
        const section = SECTION_OF[key];
        if (section) next[section] ??= describeIssue(i.path, i.message);
        else next[key] ??= i.message;
      }
      setErrors(next);
      const first = ['info', 'traits', 'programme', 'scores', 'syllabus'].find((sec) => next[sec] || (sec === 'info' && (next.code || next.nameVi || next.name || next.credits || next.universityId)));
      go(first ?? 'info');
      toast.error('Chưa lưu được', Object.values(next)[0] ?? 'Kiểm tra lại các ô được đánh dấu.');
      return;
    }
    for (const it of scheme) {
      const r = assessmentItemSchema.safeParse(it);
      if (!r.success) return void (setErrors({ scores: `Cơ cấu điểm, cột ${scheme.indexOf(it) + 1}: ${r.error.issues[0]?.message}` }), go('scores'), toast.error('Chưa lưu được', `Cơ cấu điểm, cột ${scheme.indexOf(it) + 1}: ${r.error.issues[0]?.message}`));
    }
    for (const c of crit) {
      const r = passCriterionSchema.safeParse(c);
      if (!r.success) return void (setErrors({ scores: `Điều kiện qua môn: ${r.error.issues[0]?.message}` }), go('scores'), toast.error('Chưa lưu được', `Điều kiện qua môn: ${r.error.issues[0]?.message}`));
    }
    if (entry) {
      for (const r of entry.requirements) {
        const p = requirementSchema.safeParse(r);
        if (!p.success) return void (setErrors({ programme: `“${describeRequirement(r, passMark)}”: ${p.error.issues[0]?.message}` }), go('programme'), toast.error('Chưa lưu được', `“${describeRequirement(r, passMark)}”: ${p.error.issues[0]?.message}`));
      }
    }
    setErrors({});
    try {
      const { universityId: uid, ...rest } = parsed.data;
      const saved = await saveSubject.mutateAsync(editing ? { id: subjectId!, input: rest } : { input: { universityId: uid, ...rest } });
      if (editing && majorId && entry) {
        await saveEntry.mutateAsync({
          majorId,
          subjectId: subjectId!,
          input: {
            termNo: entry.termNo ? Number(entry.termNo) : null,
            isRequired: entry.isRequired,
            choiceGroup: entry.choiceGroup || null,
            alternatives: entry.alternatives,
            requirements: entry.requirements,
          },
        });
      }
      toast.success(editing ? 'Đã lưu môn học' : 'Đã thêm môn học', `${saved.code} — ${saved.nameVi}`);
      onClose();
    } catch (e) {
      const err = toApiError(e);
      if (err.fields) setErrors(err.fields);
      toast.error('Không lưu được', err.message);
    }
  };

  const busy = saveSubject.isPending || saveEntry.isPending;
  const programmes = subject?.programmes ?? [];

  return (
    <>
    <Sheet
      open={open}
      onClose={onClose}
      size="xl"
      title={editing ? (d ? `${d.code} · ${d.nameVi}` : 'Đang tải…') : 'Thêm môn học'}
      description={editing ? 'Mọi thông tin của môn ở một chỗ. Phần “Trong chương trình” áp dụng cho chương trình đang chọn; các phần khác áp dụng cho môn ở mọi chương trình.' : 'Điền thông tin môn. Sau khi lưu, thêm môn vào chương trình ở trang Chương trình đào tạo.'}
      footer={
        <>
          {editing && majorId && entry && (
            <button
              type="button"
              className="btn btn-ghost is-danger"
              onClick={() =>
                setConfirm({
                  title: `Bỏ ${d?.code} khỏi chương trình ${programmes.find((p) => p.majorId === majorId)?.majorCode ?? ''}?`,
                  body: 'Môn vẫn còn trong danh mục môn của trường. Kỳ, môn thay thế và điều kiện đăng ký của môn trong chương trình này sẽ mất.',
                  confirmLabel: 'Bỏ khỏi chương trình',
                  run: () =>
                    remove.mutateAsync({ majorId, subjectId: subjectId! }).then(
                      () => {
                        toast.success('Đã bỏ khỏi chương trình', d?.code);
                        onClose();
                      },
                      (e) => {
                        toast.error('Không bỏ được', toApiError(e).message);
                        throw e;
                      },
                    ),
                })
              }
            >
              <Trash2 className="ic" />
              Bỏ khỏi chương trình
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Huỷ
          </button>
          <button type="button" className={cn('btn btn-primary', busy && 'is-loading')} disabled={busy || !d} onClick={() => void submit()}>
            {editing ? 'Lưu thay đổi' : 'Thêm môn'}
          </button>
        </>
      }
    >
      {!d ? (
        <p className="se-loading">Đang tải môn học…</p>
      ) : (
        <div className="se" ref={body}>
          <nav className="se-nav" aria-label="Các phần">
            {SECTIONS.filter((s) => s.id !== 'timetable' || editing).map((s) => (
              <button key={s.id} type="button" className={cn(active === s.id && 'is-on', errors[s.id] && 'is-bad')} onClick={() => go(s.id)}>
                <s.icon className="ic ic-sm" />
                {s.label}
              </button>
            ))}
          </nav>

          <div className="se-main">
            <Section id="info" title="Thông tin chung" icon={Info}>
              <div className="form-grid">
                <Field label="Trường" htmlFor="se-uni" required error={errors.universityId}>
                  <select id="se-uni" className="select" disabled={editing} value={d.universityId} onChange={(e) => (set('universityId', e.target.value), set('facultyId', ''))}>
                    <option value="">Chọn trường</option>
                    {universities.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.code} — {u.nameVi}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Khoa" htmlFor="se-fac" optional>
                  <select id="se-fac" className="select" disabled={!d.universityId} value={d.facultyId} onChange={(e) => set('facultyId', e.target.value)}>
                    <option value="">Không thuộc khoa nào</option>
                    {faculties.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.code} — {f.nameVi}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Mã môn" htmlFor="se-code" required error={errors.code} hint="Giữ đúng chữ hoa/thường, ví dụ SWE201c.">
                  <input id="se-code" className="input" maxLength={24} value={d.code} onChange={(e) => set('code', e.target.value)} />
                </Field>
                <Field label="Số tín chỉ" htmlFor="se-cr" required error={errors.credits}>
                  <input id="se-cr" className="input" inputMode="numeric" value={d.credits} onChange={(e) => set('credits', e.target.value)} />
                </Field>
                <Field label="Tên tiếng Việt" htmlFor="se-vi" required error={errors.nameVi} className="span-2">
                  <input id="se-vi" className="input" value={d.nameVi} onChange={(e) => set('nameVi', e.target.value)} />
                </Field>
                <Field label="Tên tiếng Anh" htmlFor="se-en" required error={errors.name} className="span-2">
                  <input id="se-en" className="input" value={d.name} onChange={(e) => set('name', e.target.value)} />
                </Field>
              </div>
            </Section>

            <Section id="traits" title="Đặc điểm" icon={Flame} error={errors.traits} note="Hiện cho sinh viên ở danh sách môn và trang môn.">
              <div className="se-row">
                <span className="se-k">Độ khó</span>
                <div className="se-seg" role="radiogroup" aria-label="Độ khó">
                  {DIFF.map((label, i) => (
                    <button key={label} type="button" role="radio" aria-checked={d.difficulty === i} className={cn(d.difficulty === i && 'is-on', i && `d${i}`)} onClick={() => set('difficulty', i)}>
                      {i > 0 && <b>{i}</b>}
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="se-row">
                <span className="se-k">
                  <Award className="ic ic-xs" />
                  Coursera
                </span>
                <div className="se-seg" role="radiogroup" aria-label="Chứng chỉ Coursera">
                  {(
                    [
                      ['', 'Không cần'],
                      ['required', 'Cần chứng chỉ để thi'],
                      ['bonus', 'Cần chứng chỉ, +1 điểm'],
                    ] as const
                  ).map(([v, label]) => (
                    <button key={v} type="button" role="radio" aria-checked={d.coursera === v} className={cn(d.coursera === v && 'is-on')} onClick={() => set('coursera', v)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {d.coursera && (
                <p className="se-hint">
                  {d.coursera === 'bonus'
                    ? 'Sinh viên học lần đầu, có chứng chỉ trước hạn được cộng 1 điểm vào điểm tổng. Không có chứng chỉ thì không được thi.'
                    : 'Chứng chỉ chỉ là điều kiện được thi cuối kỳ, không cộng điểm.'}
                </p>
              )}
              {d.coursera && (
                <div className="se-row">
                  <label className="se-k" htmlFor="se-coursera-url">Khoá học</label>
                  <input
                    id="se-coursera-url"
                    className="input"
                    type="url"
                    inputMode="url"
                    placeholder="https://www.coursera.org/learn/…"
                    value={d.courseraUrl}
                    onChange={(e) => set('courseraUrl', e.target.value)}
                  />
                </div>
              )}
              <div className="se-row">
                <span className="se-k">Ghi chú</span>
                <div className="se-toggles">
                  <label className={cn('se-toggle', d.hardPass && 'is-on')}>
                    <input type="checkbox" checked={d.hardPass} onChange={(e) => set('hardPass', e.target.checked)} />
                    <Flame className="ic ic-xs" />
                    Môn khó qua
                  </label>
                  <label className={cn('se-toggle', d.block3Rare && 'is-on')}>
                    <input type="checkbox" checked={d.block3Rare} onChange={(e) => set('block3Rare', e.target.checked)} />
                    <CalendarX2 className="ic ic-xs" />
                    Ít hoặc không có lớp block 3
                  </label>
                </div>
              </div>
            </Section>

            <Section id="programme" title="Trong chương trình" icon={RouteIcon} error={errors.programme}>
              {!editing ? (
                <p className="se-empty">Lưu môn trước, rồi thêm vào chương trình ở trang Chương trình đào tạo.</p>
              ) : !programmes.length ? (
                <p className="se-empty">
                  Môn chưa thuộc chương trình nào. <Link to="/admin/curriculum">Mở Chương trình đào tạo</Link> để thêm.
                </p>
              ) : (
                <>
                  {programmes.length > 1 && (
                    <div className="se-row">
                      <span className="se-k">Chương trình</span>
                      <div className="se-seg">
                        {programmes.map((p) => (
                          <button key={p.majorId} type="button" className={cn(majorId === p.majorId && 'is-on')} onClick={() => setMajorId(p.majorId)}>
                            {p.majorCode}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {!entry ? (
                    <p className="se-empty">Đang tải chương trình…</p>
                  ) : (
                    <>
                      <div className="form-grid se-grid3">
                        <Field label="Kỳ" htmlFor="se-term">
                          <select id="se-term" className="select" value={entry.termNo} onChange={(e) => setEntry({ ...entry, termNo: e.target.value })}>
                            <option value="">Tự chọn / không cố định</option>
                            {Array.from({ length: termCount }, (_, i) => i + 1).map((t) => (
                              <option key={t} value={t}>
                                Kỳ {t}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field label="Loại" htmlFor="se-req">
                          <select id="se-req" className="select" value={entry.isRequired ? 'req' : 'opt'} onChange={(e) => setEntry({ ...entry, isRequired: e.target.value === 'req' })}>
                            <option value="req">Bắt buộc</option>
                            <option value="opt">Tự chọn</option>
                          </select>
                        </Field>
                        <Field label="Nhóm chọn 1" htmlFor="se-group" optional hint="Các môn cùng nhóm: học một là đủ (vd. khoá luận).">
                          <input id="se-group" className="input" placeholder="graduation" value={entry.choiceGroup} onChange={(e) => setEntry({ ...entry, choiceGroup: e.target.value })} />
                        </Field>
                      </div>

                      <div className="se-block">
                        <h4>
                          <Shuffle className="ic ic-xs" />
                          Môn thay thế
                        </h4>
                        <p className="se-hint">Mã môn khoá cũ hoặc môn tương đương; sinh viên chỉ học một trong số này hoặc môn chính.</p>
                        <div className="se-chips">
                          {entry.alternatives.map((c) => (
                            <span key={c} className="se-chip">
                              {c}
                              <button type="button" aria-label={`Bỏ ${c}`} onClick={() => setEntry({ ...entry, alternatives: entry.alternatives.filter((x) => x !== c) })}>
                                <X className="ic ic-xs" />
                              </button>
                            </span>
                          ))}
                          <input
                            className="se-chip-in"
                            placeholder={entry.alternatives.length ? 'Thêm mã…' : 'Gõ mã rồi Enter, ví dụ SWE102'}
                            value={altText}
                            onChange={(e) => setAltText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ',') {
                                e.preventDefault();
                                addAlt(altText);
                              } else if (e.key === 'Backspace' && !altText && entry.alternatives.length) {
                                setEntry({ ...entry, alternatives: entry.alternatives.slice(0, -1) });
                              }
                            }}
                            onBlur={() => addAlt(altText)}
                          />
                        </div>
                      </div>

                      <div className="se-block">
                        <h4>
                          <ListChecks className="ic ic-xs" />
                          Điều kiện để đăng ký môn
                        </h4>
                        <p className="se-hint">Phải thoả tất cả. Mã màu vàng là môn không có trong chương trình.</p>
                        <RequirementList value={entry.requirements} onChange={(v) => setEntry({ ...entry, requirements: v })} options={options} termCount={termCount} passMark={passMark} />
                      </div>
                    </>
                  )}
                </>
              )}
            </Section>

            <Section id="scores" title="Cơ cấu điểm & điều kiện qua môn" icon={PieChart} error={errors.scores} note="Áp dụng cho môn ở mọi chương trình.">
              <div className="se-block">
                <h4>
                  <PieChart className="ic ic-xs" />
                  Cơ cấu điểm
                </h4>
                <p className="se-hint">
                  Các cột điểm, tỉ trọng và <b>điều kiện hoàn thành</b> (ví dụ Final exam ≥ 4, có thi lại) như bảng Assessment trên FLM. Điều kiện hoàn thành của từng cột chính là điều kiện qua môn của cột đó, không cần nhập lại bên dưới.
                </p>
                <AssessmentEditor value={scheme} onChange={setScheme} />
              </div>
              <div className="se-block">
                <h4>
                  <ListChecks className="ic ic-xs" />
                  Điều kiện qua môn
                </h4>
                {fromScheme.length > 0 && (
                  <div className="se-auto">
                    <span>Tự động từ cơ cấu điểm</span>
                    {fromScheme.map((t) => (
                      <b key={t}>{t}</b>
                    ))}
                  </div>
                )}
                {dupes.length > 0 && (
                  <div className="se-merge">
                    <p>
                      {dupes.map((x) => x.c.label).join(', ')} đang được nhập ở cả hai nơi. Sinh viên giờ chỉ nhập một lần (điểm tự lấy từ cột {dupes.map((x) => x.item.name).join(', ')}).
                    </p>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={mergeDupes}>
                      Gộp vào cơ cấu điểm
                    </button>
                  </div>
                )}
                <p className="se-hint">Thêm ở đây những điều kiện ngoài cột điểm: điểm tổng, số buổi vắng, không điểm liệt, chứng chỉ… Việc kèm theo bài thi (Speaking, Interview, hỏi code) đặt ngay ở cột điểm bằng nút “Kèm”. Chỉ thêm “Cột điểm” ở đây khi cột có phần thi tính điểm riêng.</p>
                <PassCriteriaEditor value={crit} onChange={setCrit} />
              </div>
            </Section>

            {editing && subjectId && d.universityId && (
              <Section id="timetable" title="Thời khoá biểu" icon={CalendarDays} note="Lịch học và lịch thi của các lớp học môn này, dán từ FLM/FAP. Lưu riêng, không cần bấm Lưu môn học.">
                <TimetableAdmin subjectId={subjectId} universityId={d.universityId} subjectCode={d.code} />
              </Section>
            )}

            <Section id="syllabus" title="Đề cương" icon={ClipboardList} error={errors.syllabus} note="Hiện ở mục “Môn này học gì” cho sinh viên.">
              <Field label="Mô tả" htmlFor="se-desc" optional error={errors.description}>
                <textarea id="se-desc" className="textarea" rows={4} value={d.description} onChange={(e) => set('description', e.target.value)} />
              </Field>
              <div className="form-grid">
                <Field label="Nội dung chính" htmlFor="se-topics" optional hint="Mỗi dòng một chủ đề. Thêm liên kết học sau dấu |, vd. MOOC 1: … | https://www.coursera.org/learn/…">
                  <textarea id="se-topics" className="textarea" rows={6} value={d.topics} onChange={(e) => set('topics', e.target.value)} />
                </Field>
                <Field label="Chuẩn đầu ra" htmlFor="se-out" optional hint="Mỗi dòng một chuẩn đầu ra.">
                  <textarea id="se-out" className="textarea" rows={6} value={d.outcomes} onChange={(e) => set('outcomes', e.target.value)} />
                </Field>
              </div>
              <Field label="Cách đánh giá (tóm tắt)" htmlFor="se-assess" optional hint="Ví dụ: Lab 30%, Progress test 20%, Final 50%.">
                <input id="se-assess" className="input" value={d.assessment} onChange={(e) => set('assessment', e.target.value)} />
              </Field>
            </Section>
          </div>
        </div>
      )}
    </Sheet>
    <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

/** Which section shows a validation message for each field without its own input error. */
const SECTION_OF: Record<string, string> = {
  facultyId: 'info',
  difficulty: 'traits',
  coursera: 'traits',
  courseraUrl: 'traits',
  block3Rare: 'traits',
  hardPass: 'traits',
  assessmentScheme: 'scores',
  passCriteria: 'scores',
  description: 'syllabus',
  topics: 'syllabus',
  outcomes: 'syllabus',
  assessment: 'syllabus',
};
const FIELD_LABEL: Record<string, string> = {
  courseraUrl: 'Liên kết khoá học',
  assessmentScheme: 'Cơ cấu điểm',
  passCriteria: 'Điều kiện qua môn',
  topics: 'Nội dung chính',
  outcomes: 'Chuẩn đầu ra',
  description: 'Mô tả',
  assessment: 'Cách đánh giá',
  difficulty: 'Độ khó',
};
const PART_LABEL: Record<string, string> = { name: 'tên', parts: 'số phần', weight: 'tỉ trọng', min: 'điểm tối thiểu', extras: 'phần kèm theo', group: 'cột cha' };
function describeIssue(path: (string | number)[], message: string) {
  const [field, index, part] = path;
  let where = FIELD_LABEL[String(field)] ?? String(field);
  if (typeof index === 'number') where += field === 'assessmentScheme' || field === 'passCriteria' ? `, cột ${index + 1}` : `, dòng ${index + 1}`;
  if (typeof part === 'string') where += ` (${PART_LABEL[part] ?? part})`;
  return `${where}: ${message}`;
}

function Section({ id, title, icon: Icon, note, error, children }: { id: string; title: string; icon: typeof Info; note?: string; error?: string; children: ReactNode }) {
  return (
    <section id={`se-${id}`} className="se-sec">
      <header>
        <h3>
          <Icon className="ic ic-sm" />
          {title}
        </h3>
        {note && <p>{note}</p>}
      </header>
      {error && (
        <p className="se-err" role="alert">
          {error}
        </p>
      )}
      {children}
    </section>
  );
}
