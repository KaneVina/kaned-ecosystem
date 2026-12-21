import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, BookPlus, CalendarMinus, CalendarPlus, GripVertical, Pencil, Plus, Route as RouteIcon, SearchX, Trash2 } from 'lucide-react';
import {
  describeRequirement,
  requirementCodes,
  assessmentItemSchema,
  passCriterionSchema,
  requirementSchema,
  type CurriculumSubjectDto,
  type AssessmentItem,
  type PassCriterion,
  type Requirement,
} from '@kaned/shared';
import { Field } from '@/components/ui/Field';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
  useAddToCurriculum,
  useCandidates,
  useCurriculumAdmin,
  useFacultiesAdmin,
  useMajorsAdmin,
  useRemoveFromCurriculum,
  useSaveMajor,
  useUniversitiesAdmin,
  useUpdateCurriculum,
} from './api';
import { AdminHead, ConfirmDialog, EmptyBlock, SearchBox, Sheet, Swatch, useDebounced, type ConfirmState } from './ui';
import { MajorForm } from './forms';
import { SubjectForm } from './SubjectsPage';
import { SubjectEditor } from './SubjectEditor';
import { RequirementList, type CodeOption } from './RequirementEditor';
import { PassCriteriaEditor } from './PassCriteriaEditor';
import { AssessmentEditor } from './AssessmentEditor';
import { useAdminCrumbs } from './AdminShell';
import { Picker } from '@/components/ui/Picker';

/** Heavier than this per term is worth a second look. */
const HEAVY_CREDITS = 20;

/** The column for subjects outside the programme: no term, no credits, but needed to graduate. */
const OUT = 'out';
type Col = number | null | typeof OUT;

/* ───────────────────────────── add sheet ───────────────────────────── */

function AddSheet({ majorId, universityId, term, termCount, onClose }: { majorId: string; universityId: string; term: Col | undefined; termCount: number; onClose: () => void }) {
  const toast = useToast();
  const open = term !== undefined;
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const [picked, setPicked] = useState<string[]>([]);
  const [termNo, setTermNo] = useState('');
  const [newSubject, setNewSubject] = useState(false);
  const { data: candidates = [], isFetching } = useCandidates(majorId, query, open);
  const add = useAddToCurriculum();

  useEffect(() => {
    if (open) {
      setQ('');
      setPicked([]);
      setTermNo(term === OUT ? OUT : term ? String(term) : '');
    }
  }, [open, term]);

  const submit = async () => {
    try {
      for (const subjectId of picked) {
        const outside = termNo === OUT;
        await add.mutateAsync({ majorId, input: { subjectId, termNo: termNo && !outside ? Number(termNo) : null, outside, isRequired: true, choiceGroup: null, requirements: [] } });
      }
      toast.success(`Đã thêm ${picked.length} môn`, termNo === OUT ? 'vào phần ngoài chương trình' : termNo ? `vào kỳ ${termNo}` : 'chưa xếp kỳ');
      onClose();
    } catch (e) {
      toast.error('Không thêm được', toApiError(e).message);
    }
  };

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title="Thêm môn vào chương trình"
        description="Chọn từ các môn của trường chưa có trong chương trình, hoặc tạo môn mới."
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setNewSubject(true)}>
              <BookPlus className="ic" />
              Tạo môn mới
            </button>
            <span className="spacer" />
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Huỷ
            </button>
            <button type="button" className={cn('btn btn-primary', add.isPending && 'is-loading')} disabled={!picked.length || add.isPending} onClick={submit}>
              Thêm {picked.length || ''} môn
            </button>
          </>
        }
      >
        <section className="sheet-section">
          <div className="form-grid">
            <Field label="Xếp vào kỳ" htmlFor="a-term">
              <Picker id="a-term" className="select" value={termNo} onChange={(e) => setTermNo(e.target.value)}>
                <option value="">Chưa xếp kỳ</option>
                {Array.from({ length: termCount }, (_, i) => i + 1).map((t) => (
                  <option key={t} value={t}>
                    Kỳ {t}
                  </option>
                ))}
                <option value={OUT}>Ngoài chương trình (phải qua để tốt nghiệp)</option>
              </Picker>
            </Field>
            <Field label="Tìm môn" htmlFor="a-q">
              <SearchBox value={q} onChange={setQ} placeholder="Mã hoặc tên môn" />
            </Field>
          </div>
          <div className="cand-list" aria-busy={isFetching}>
            {candidates.length === 0 && !isFetching ? (
              <EmptyBlock icon={SearchX} title={query ? 'Không có môn khớp' : 'Mọi môn của trường đã có trong chương trình'} text="Tạo môn mới, nó sẽ hiện ngay trong danh sách này." />
            ) : (
              candidates.map((s) => {
                const on = picked.includes(s.id);
                return (
                  <button key={s.id} type="button" className="cand" aria-pressed={on} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== s.id) : [...p, s.id]))}>
                    <div>
                      <span className="cell-title">
                        <span className="cell-code">{s.code}</span> · {s.nameVi}
                      </span>
                      <span className="cell-sub">{s.credits} tín chỉ</span>
                    </div>
                    {on && <span className="st st-admin">Đã chọn</span>}
                  </button>
                );
              })
            )}
          </div>
        </section>
      </Sheet>
      <SubjectForm open={newSubject} universityId={universityId} onClose={() => setNewSubject(false)} />
    </>
  );
}

/* ───────────────────────────── board ───────────────────────────── */

function RuleChips({ entry, known, passMark }: { entry: CurriculumSubjectDto; known: Set<string>; passMark: number }) {
  if (!entry.requirements.length) return <span className="cb-none">Không có điều kiện</span>;
  const shown = entry.requirements.slice(0, 3);
  return (
    <div className="cb-reqs">
      {shown.map((r, i) => {
        const unknown = requirementCodes(r).some((c) => !known.has(c));
        const text = r.kind === 'subject' ? `${r.codes.join('/')} ${r.min === 'pass' ? 'qua' : `≥${r.min}`}` : describeRequirement(r, passMark);
        return (
          <span key={i} className={cn('cb-req', r.kind !== 'subject' && 'is-group', unknown && r.kind === 'subject' && 'is-warn')} title={describeRequirement(r, passMark)}>
            <span>{text}</span>
          </span>
        );
      })}
      {entry.requirements.length > 3 && <span className="cb-req is-group">+{entry.requirements.length - 3}</span>}
    </div>
  );
}

function MajorPicker() {
  const { data: majors = [], isLoading } = useMajorsAdmin();
  const { data: universities = [] } = useUniversitiesAdmin();
  const byUni = universities.map((u) => ({ u, majors: majors.filter((m) => m.faculty?.universityId === u.id) })).filter((g) => g.majors.length);

  return (
    <>
      <AdminHead title="Chương trình đào tạo" description="Chọn một ngành để xếp môn theo kỳ và đặt điều kiện tiên quyết. Trang Môn học & điều kiện của sinh viên tính từ dữ liệu này." />
      {isLoading ? (
        <div className="skel" style={{ height: 200, borderRadius: 14 }} />
      ) : !byUni.length ? (
        <EmptyBlock
          icon={RouteIcon}
          title="Chưa có ngành nào"
          text="Thêm trường, khoa và ngành trước, rồi quay lại đây để xếp chương trình."
          action={
            <Link to="/admin/universities" className="btn btn-primary btn-sm">
              Mở Trường học
            </Link>
          }
        />
      ) : (
        byUni.map(({ u, majors: list }) => (
          <section key={u.id} className="adm-panel">
            <div className="adm-panel-head">
              <Swatch color={u.color} />
              <h2>{u.nameVi}</h2>
            </div>
            <div className="major-rows" style={{ padding: 14 }}>
              {list.map((m) => (
                <Link key={m.id} to={`/admin/curriculum/${m.id}`} className="major-row">
                  <div>
                    <span className="cell-title">
                      <span className="cell-code">{m.code}</span> · {m.nameVi}
                    </span>
                    <span className="cell-sub">{m.faculty?.nameVi}</span>
                  </div>
                  <div className="major-meta">
                    <span>
                      <b>{m.termCount}</b> kỳ
                    </span>
                    <span>
                      <b>{m.subjectCount}</b> môn
                    </span>
                    <span>
                      <b>{m.plannedCredits}</b>/{m.totalCredits} TC
                    </span>
                  </div>
                  <ArrowRight className="ic" style={{ color: 'var(--ink-3)' }} />
                </Link>
              ))}
            </div>
          </section>
        ))
      )}
    </>
  );
}

export function CurriculumPage() {
  const { majorId } = useParams();
  if (!majorId) return <MajorPickerPage />;
  return <Board key={majorId} majorId={majorId} />;
}

function MajorPickerPage() {
  useAdminCrumbs([{ label: 'Chương trình đào tạo' }]);
  return <MajorPicker />;
}

function Board({ majorId }: { majorId: string }) {
  const toast = useToast();
  const navigate = useNavigate();
  const { data, isLoading, isError } = useCurriculumAdmin(majorId);
  const { data: allMajors = [] } = useMajorsAdmin();
  const update = useUpdateCurriculum();
  const saveMajor = useSaveMajor();
  const major = allMajors.find((m) => m.id === majorId);
  const universityId = major?.faculty?.universityId ?? '';
  const { data: faculties = [] } = useFacultiesAdmin(universityId || undefined);
  const [editing, setEditing] = useState<CurriculumSubjectDto | null>(null);
  const [adding, setAdding] = useState<Col | undefined>(undefined);
  const [majorForm, setMajorForm] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  // Moves show at once; the server's answer replaces them.
  const [moved, setMoved] = useState<Record<string, { termNo: number | null; outside: boolean }>>({});
  useAdminCrumbs([{ label: 'Chương trình đào tạo', to: '/admin/curriculum' }, { label: major?.code ?? '…' }], [major?.code]);

  useEffect(() => setMoved({}), [data]);

  const termCount = major?.termCount ?? data?.major.termCount ?? 8;
  const passMark = major?.passMark ?? data?.major.passMark ?? 5;
  const subjects = useMemo(
    () => (data?.subjects ?? []).map((s) => (s.id in moved ? { ...s, ...moved[s.id] } : s)),
    [data, moved],
  );
  const known = useMemo(() => new Set(subjects.map((s) => s.code)), [subjects]);
  const options = useMemo<CodeOption[]>(() => subjects.map((s) => ({ code: s.code, name: s.nameVi })), [subjects]);
  const columns: Col[] = [
    ...Array.from({ length: termCount }, (_, i) => i + 1),
    ...(subjects.some((s) => !s.outside && (!s.termNo || s.termNo > termCount)) ? [null] : []),
    OUT,
  ];
  const inColumn = (t: Col) =>
    subjects
      .filter((s) => (t === OUT ? s.outside : s.outside ? false : t === null ? !s.termNo || s.termNo > termCount : s.termNo === t))
      .sort((a, b) => a.code.localeCompare(b.code));
  const credits = subjects.filter((s) => s.isRequired && !s.outside).reduce((n, s) => n + s.credits, 0);
  const outsideCount = subjects.filter((s) => s.outside).length;

  const drop = (t: Col) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData('text/plain') || dragId;
    setDragId(null);
    const entry = subjects.find((s) => s.id === id);
    if (!entry) return;
    const outside = t === OUT;
    const termNo = t === OUT ? null : t;
    if (entry.outside === outside && (outside || (entry.termNo ?? null) === termNo)) return;
    setMoved((m) => ({ ...m, [entry.id]: { termNo, outside } }));
    update.mutate(
      { majorId, subjectId: entry.id, input: { termNo, outside } },
      {
        onSuccess: () => toast.success(`Đã chuyển ${entry.code}`, outside ? 'ra ngoài chương trình' : termNo ? `sang kỳ ${termNo}` : 'về chưa xếp kỳ'),
        onError: (err) => {
          setMoved(({ [entry.id]: _, ...rest }) => rest);
          toast.error('Không chuyển được', toApiError(err).message);
        },
      },
    );
  };

  const changeTerms = (delta: 1 | -1) => {
    const next = termCount + delta;
    saveMajor.mutate(
      { id: majorId, input: { termCount: next } },
      {
        onSuccess: () => toast.success(delta > 0 ? `Đã thêm kỳ ${next}` : `Đã bớt kỳ ${termCount}`),
        onError: (e) => toast.error('Không đổi được số kỳ', toApiError(e).message),
      },
    );
  };

  if (isError) return <EmptyBlock icon={RouteIcon} title="Không tìm thấy ngành" text="Ngành này có thể đã bị xoá." action={<Link to="/admin/curriculum" className="btn btn-secondary btn-sm">Chọn ngành khác</Link>} />;

  return (
    <>
      <AdminHead
        title={major ? `${major.code} · ${major.nameVi}` : 'Chương trình đào tạo'}
        description={
          <span className="cb-summary">
            <span>
              <b>{subjects.length}</b> môn
            </span>
            <span>
              <b>{credits}</b>/{major?.totalCredits ?? '–'} tín chỉ bắt buộc
            </span>
            <span>
              Qua môn ≥ <b>{passMark.toFixed(1)}</b>
            </span>
            <span>
              <b>{termCount}</b> kỳ
            </span>
            {outsideCount > 0 && (
              <span>
                <b>{outsideCount}</b> môn ngoài chương trình
              </span>
            )}
          </span>
        }
        actions={
          <>
            <Picker className="select" style={{ width: 'auto', height: 32, fontSize: 13 }} value={majorId} onChange={(e) => navigate(`/admin/curriculum/${e.target.value}`)} aria-label="Đổi ngành">
              {allMajors.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.nameVi}
                </option>
              ))}
            </Picker>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMajorForm(true)} disabled={!major}>
              <Pencil className="ic" />
              Sửa ngành
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(null)}>
              <Plus className="ic" />
              Thêm môn
            </button>
          </>
        }
      />

      <div className="cb-bar">
        <span className="cb-hint">
          <GripVertical className="ic" />
          Kéo thẻ môn sang kỳ khác để đổi kỳ. Bấm vào thẻ để sửa điều kiện.
        </span>
        <span className="cb-legend">
          <span>
            <span className="cb-req">PRO192 qua</span> Môn tiên quyết
          </span>
          <span>
            <span className="cb-req is-group">Nhóm</span> Điều kiện nhóm
          </span>
          <span>
            <span className="cb-req is-warn">Mã</span> Mã chưa có trong chương trình
          </span>
        </span>
      </div>

      {isLoading ? (
        <div className="cb-board">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="skel" style={{ height: 360, borderRadius: 14 }} />
          ))}
        </div>
      ) : (
        <div className="cb-board">
          {columns.map((t) => {
            const list = inColumn(t);
            const sum = list.filter((s) => s.isRequired).reduce((n, s) => n + s.credits, 0);
            const key = t === null ? 'none' : String(t);
            const out = t === OUT;
            return (
              <section
                key={key}
                className={cn('cb-col', out && 'is-outside', over === key && 'is-over')}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (over !== key) setOver(key);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
                }}
                onDrop={drop(t)}
                aria-label={out ? 'Ngoài chương trình' : t ? `Kỳ ${t}` : 'Chưa xếp kỳ'}
              >
                <header className="cb-col-head">
                  <h3>{out ? 'Ngoài chương trình' : t ? `Kỳ ${t}` : 'Chưa xếp kỳ'}</h3>
                  <span>{list.length} môn</span>
                  {out ? null : (
                    <span className={cn('cb-cr', sum > HEAVY_CREDITS && 'is-heavy')} title={sum > HEAVY_CREDITS ? 'Nhiều hơn 20 tín chỉ bắt buộc' : undefined}>
                      {sum} TC
                    </span>
                  )}
                </header>
                {out && <p className="cb-col-note">Phải qua các môn này mới được tốt nghiệp, nhưng chúng không thuộc kỳ nào và không tính tín chỉ.</p>}
                <div className="cb-list">
                  {list.length === 0 ? (
                    <div className="cb-empty">{out ? 'Thả môn bắt buộc để tốt nghiệp vào đây' : 'Thả môn vào đây'}</div>
                  ) : (
                    list.map((s, i) => (
                      <button
                        key={s.id}
                        type="button"
                        draggable
                        className={cn('cb-card', !s.isRequired && 'is-elective', dragId === s.id && 'is-dragging')}
                        style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', s.id);
                          e.dataTransfer.effectAllowed = 'move';
                          setDragId(s.id);
                        }}
                        onDragEnd={() => (setDragId(null), setOver(null))}
                        onClick={() => setEditing(data?.subjects.find((x) => x.id === s.id) ?? s)}
                      >
                        <span className="cb-card-top">
                          <span className="cell-code">{s.code}</span>
                          {s.choiceGroup && <span className="cb-tag">{s.choiceGroup}</span>}
                          {!s.isRequired && !s.choiceGroup && <span className="cb-tag is-gray">Tự chọn</span>}
                          {s.outside && <span className="cb-tag is-out">Cần để tốt nghiệp</span>}
                          <span className="cb-credits">{s.credits} TC</span>
                        </span>
                        <span className="cb-name">{s.nameVi}</span>
                        <RuleChips entry={s} known={known} passMark={passMark} />
                      </button>
                    ))
                  )}
                </div>
                <button type="button" className="cb-add" onClick={() => setAdding(t)}>
                  <Plus className="ic" />
                  Thêm môn
                </button>
              </section>
            );
          })}
          <div className="cb-col is-new" role="group" aria-label="Số kỳ">
            <button type="button" className="btn btn-soft" onClick={() => changeTerms(1)} disabled={saveMajor.isPending || termCount >= 20}>
              <CalendarPlus className="ic" />
              Thêm kỳ {termCount + 1}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => changeTerms(-1)} disabled={saveMajor.isPending || termCount <= 1 || inColumn(termCount).length > 0} title={inColumn(termCount).length ? `Kỳ ${termCount} còn môn` : undefined}>
              <CalendarMinus className="ic" />
              Bớt kỳ {termCount}
            </button>
          </div>
        </div>
      )}

      {!isLoading && subjects.length === 0 && (
        <EmptyBlock
          icon={RouteIcon}
          title="Chương trình chưa có môn nào"
          text="Thêm môn vào từng kỳ, rồi bấm vào thẻ môn để đặt điều kiện tiên quyết."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(1)}>
              <Plus className="ic" />
              Thêm môn vào kỳ 1
            </button>
          }
        />
      )}

      <SubjectEditor open={Boolean(editing)} subjectId={editing?.id} majorId={majorId} onClose={() => setEditing(null)} />
      <AddSheet majorId={majorId} universityId={universityId} term={adding} termCount={termCount} onClose={() => setAdding(undefined)} />
      {major && <MajorForm open={majorForm} faculties={faculties} major={major} onClose={() => setMajorForm(false)} />}
    </>
  );
}
