import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, ClipboardPaste, Link2, Users, CalendarClock, CalendarDays, CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, GraduationCap, Lock, Pencil, Plus, Settings2, Sparkles, Trash2, X } from 'lucide-react';
import {
  addDays,
  fmtDate,
  fmtDayMonth,
  weekStart,
  type TimetableClassDetailDto,
  type TimetableClassDto,
  type TimetableClassSubjectDto,
  type TimetableTermDto,
} from '@kaned/shared';
import { cn } from '@/lib/cn';
import { toApiError } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { useAdminCrumbs } from '../AdminShell';
import { useCurriculumAdmin, useMajorsAdmin, useSubjectsAdmin, useUniversitiesAdmin } from '../api';
import { ConfirmDialog, EmptyBlock, SearchBox, Sheet, useDebounced, type ConfirmState } from '../ui';
import { Agenda, DayStrip, WeekView, useIsNarrow } from '../../timetable/Calendar';
import { ItemDetail } from '../../timetable/Drawer';
import { toItems, useNow, type CalItem } from '../../timetable/model';
import '../../timetable/timetable.css';
import { ensureSubject, useCreateClass, useDeleteClass, useTimetableClass, useTimetableClasses, useTimetableTerms, useUpdateClass } from './api';
import { ClassExams, ExamEditor, SessionEditor, SubjectSessions } from './TimetableAdmin';
import { ClassPeople } from './ClassPeople';
import { TermExams } from './TermExams';
import { Picker } from '@/components/ui/Picker';

/**
 * Admin → Thời khoá biểu. Pick a term, set up its classes (a class studies several subjects), open a class
 * and paste each subject's FLM table and the class's FAP exam table. Only the current and the next term
 * take new timetables; older terms are read only.
 */
export default function AdminTimetablePage() {
  useAdminCrumbs([{ label: 'Thời khoá biểu' }]);
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const unis = useUniversitiesAdmin();
  const universityId = params.get('u') ?? unis.data?.find((u) => u.id === user?.universityId)?.id ?? unis.data?.[0]?.id;
  const terms = useTimetableTerms(universityId);
  const termCode = params.get('term') ?? terms.data?.find((t) => t.current)?.code ?? terms.data?.[0]?.code;
  const term = terms.data?.find((t) => t.code === termCode);
  const classes = useTimetableClasses(universityId, termCode);
  const classId = params.get('class') ?? undefined;
  const mode = params.get('mode') === 'exams' ? 'exams' : 'classes';
  const narrow = useIsNarrow();
  const [q, setQ] = useState('');
  const [form, setForm] = useState<{ cls?: TimetableClassDto } | null>(null);

  const set = (patch: Record<string, string | null>) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        for (const [k, v] of Object.entries(patch)) v === null ? n.delete(k) : n.set(k, v);
        return n;
      },
      { replace: true },
    );

  // On a wide screen the first class opens by itself; on a phone the list comes first.
  const list = classes.data?.classes;
  useEffect(() => {
    if (narrow || !list) return;
    if (!classId || !list.some((c) => c.id === classId)) {
      if (list[0]) set({ class: list[0].id });
      else if (classId) set({ class: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, narrow]);

  const shown = useMemo(() => (list ?? []).filter((c) => !q.trim() || c.code.toLowerCase().includes(q.trim().toLowerCase()) || c.subjects.some((s) => s.code.toLowerCase().includes(q.trim().toLowerCase()))), [list, q]);
  const readOnly = !term?.writable;

  return (
    <div className={cn('ttp', classId && 'has-class')}>
      <header className="adm-head ttp-head">
        <div>
          <h1>Thời khoá biểu</h1>
          <p>Chọn kỳ, tạo lớp với các môn của lớp, rồi dán lịch từng môn từ FLM và lịch thi của lớp từ FAP.</p>
        </div>
        <div className="adm-head-actions">
          {(unis.data?.length ?? 0) > 1 && (
            <Picker className="select" aria-label="Trường" value={universityId ?? ''} onChange={(e) => set({ u: e.target.value, term: null, class: null })}>
              {unis.data!.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} · {u.name}
                </option>
              ))}
            </Picker>
          )}
          {universityId && user?.role === 'ADMIN' && (
            <Link className="btn btn-secondary" to={`/admin/universities/${universityId}?tab=timetable`}>
              <Settings2 className="ic ic-sm" />
              Slot, toà nhà, ngày nghỉ
            </Link>
          )}
        </div>
      </header>

      <div className="ttp-terms" role="tablist" aria-label="Kỳ học">
        {terms.isLoading && <span className="ttp-skel-chip" aria-busy="true" />}
        {terms.data?.map((t) => (
          <button key={t.code} type="button" role="tab" aria-selected={t.code === termCode} className={cn('ttp-term', t.code === termCode && 'is-on', !t.writable && 'is-past')} onClick={() => set({ term: t.code, class: null })}>
            <b>{t.code}</b>
            <small>{t.current ? 'Hiện tại' : t.next ? 'Kỳ tới' : t.name !== t.code ? t.name : 'Chỉ xem'}</small>
            {t.classCount > 0 && <span className="ttp-term-n">{t.classCount} lớp</span>}
            {!t.writable && <Lock className="ic ic-xs" aria-label="Chỉ xem" />}
          </button>
        ))}
      </div>

      <div className="seg ttp-mode" role="tablist" aria-label="Nhập theo">
        <button type="button" role="tab" aria-selected={mode === 'classes'} aria-pressed={mode === 'classes'} onClick={() => set({ mode: null })}>
          <GraduationCap className="ic ic-sm" /> Lớp và lịch học
        </button>
        <button type="button" role="tab" aria-selected={mode === 'exams'} aria-pressed={mode === 'exams'} onClick={() => set({ mode: 'exams' })}>
          <CalendarClock className="ic ic-sm" /> Lịch thi theo môn
        </button>
      </div>

      {mode === 'exams' && universityId && termCode ? (
        <TermExams universityId={universityId} term={termCode} />
      ) : (
      <div className="ttp-body">
        <aside className="ttp-side" aria-label={`Các lớp kỳ ${termCode ?? ''}`}>
          <div className="ttp-side-head">
            <SearchBox value={q} onChange={setQ} placeholder="Tìm lớp, môn" />
            <button type="button" className="btn btn-primary" onClick={() => setForm({})} disabled={readOnly || !term} title={readOnly ? `Kỳ ${termCode} chỉ xem được` : undefined}>
              <Plus className="ic ic-sm" />
              Thêm lớp
            </button>
          </div>
          {term && (
            <p className="ttp-side-note">
              {term.startsOn && term.endsOn ? `${term.name} · ${fmtDate(term.startsOn)} – ${fmtDate(term.endsOn)}` : term.name}
              {readOnly && ' · chỉ xem'}
            </p>
          )}
          {classes.isLoading ? (
            <div className="ttp-list">
              {[0, 1, 2].map((i) => (
                <div key={i} className="ttp-skel-row" />
              ))}
            </div>
          ) : classes.isError ? (
            <p className="tta-note is-error" role="alert">
              Chưa tải được danh sách lớp.{' '}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void classes.refetch()}>
                Thử lại
              </button>
            </p>
          ) : !list?.length ? (
            <EmptyBlock
              icon={GraduationCap}
              title={`Kỳ ${termCode ?? ''} chưa có lớp`}
              text={readOnly ? 'Kỳ này chỉ xem được.' : 'Thêm lớp, chọn các môn của lớp, rồi dán lịch cho từng môn.'}
              action={
                !readOnly && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm({})}>
                    <Plus className="ic ic-sm" />
                    Thêm lớp
                  </button>
                )
              }
            />
          ) : (
            <ul className="ttp-list">
              {shown.map((c) => (
                <li key={c.id}>
                  <button type="button" className={cn('ttp-class', c.id === classId && 'is-on')} aria-current={c.id === classId ? 'true' : undefined} onClick={() => set({ class: c.id })}>
                    <span className="ttp-class-top">
                      <b>{c.code}</b>
                      {c.major && (
                        <span className="ttp-chip">
                          {c.major.code}
                          {c.termNo ? ` · Kỳ ${c.termNo}` : ''}
                        </span>
                      )}
                    </span>
                    <span className="ttp-class-subs">{c.subjects.length ? c.subjects.map((s) => s.code).join(' · ') : 'Chưa có môn'}</span>
                    <small>
                      {c.subjects.length} môn · {c.sessions} buổi học · {c.exams} buổi thi
                    </small>
                    <ChevronRight className="ic ic-sm ttp-class-go" aria-hidden />
                  </button>
                </li>
              ))}
              {!shown.length && <li className="ttp-side-note">Không có lớp nào khớp “{q}”.</li>}
            </ul>
          )}
        </aside>

        <section className="ttp-main" aria-label="Lớp đang mở">
          {classId ? (
            <ClassPanel key={classId} classId={classId} onBack={() => set({ class: null })} onEdit={(cls) => setForm({ cls })} onDeleted={() => set({ class: null })} onExamsByTerm={() => set({ mode: 'exams' })} />
          ) : (
            !narrow && list && list.length > 0 && <EmptyBlock icon={CalendarDays} title="Chọn một lớp" text="Chọn lớp bên trái để xem lịch tuần, dán lịch từng môn và lịch thi." />
          )}
        </section>
      </div>

      )}

      {universityId && term && form && (
        <ClassForm
          open
          universityId={universityId}
          term={term}
          cls={form.cls}
          onClose={() => setForm(null)}
          onSaved={(c) => {
            setForm(null);
            set({ class: c.id, view: 'subjects' });
          }}
        />
      )}
    </div>
  );
}

/* ─────────────────────────────── one class ─────────────────────────────── */

type Tab = 'week' | 'subjects' | 'exams' | 'people';

function ClassPanel({ classId, onBack, onEdit, onDeleted, onExamsByTerm }: { classId: string; onBack: () => void; onEdit: (c: TimetableClassDto) => void; onDeleted: () => void; onExamsByTerm: () => void }) {
  const { data, isLoading, isError, refetch } = useTimetableClass(classId);
  const [params, setParams] = useSearchParams();
  const tab = (params.get('view') as Tab | null) ?? 'week';
  const setTab = (t: Tab) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.set('view', t);
        return n;
      },
      { replace: true },
    );
  const [openSubject, setOpenSubject] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const del = useDeleteClass();
  const toast = useToast();

  if (isLoading) return <div className="tta-skel" aria-busy="true" aria-label="Đang tải lớp" />;
  if (isError || !data)
    return (
      <p className="tta-note is-error" role="alert">
        Chưa tải được lớp này.{' '}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refetch()}>
          Thử lại
        </button>
      </p>
    );
  const c = data.class;
  const readOnly = !data.term?.writable;
  const askDelete = () =>
    setConfirm({
      title: `Xoá lớp ${c.code} kỳ ${c.termCode}?`,
      body: c.sessions || c.exams ? `${c.sessions} buổi học và ${c.exams} buổi thi của lớp trong kỳ này cũng bị xoá. Không hoàn tác được.` : 'Lớp chưa có lịch nào.',
      confirmLabel: 'Xoá lớp',
      typeToConfirm: c.sessions || c.exams ? c.code : undefined,
      run: () =>
        del.mutateAsync(c.id, {
          onSuccess: () => (toast.success(`Đã xoá lớp ${c.code}`), onDeleted()),
          onError: (e) => toast.error('Chưa xoá được lớp', toApiError(e).message),
        }),
    });

  return (
    <div className="ttp-panel">
      <div className="ttp-panel-head">
        <button type="button" className="btn btn-ghost btn-sm ttp-back" onClick={onBack}>
          <ArrowLeft className="ic ic-sm" />
          Các lớp
        </button>
        <div className="ttp-title">
          <h2>{c.code}</h2>
          <span className="ttp-chip is-term">
            {c.termCode}
            {data.term?.current ? ' · hiện tại' : data.term?.next ? ' · kỳ tới' : ''}
          </span>
          {c.major && (
            <span className="ttp-chip">
              {c.major.nameVi}
              {c.termNo ? ` · Kỳ ${c.termNo}` : ''}
            </span>
          )}
        </div>
        {!readOnly && (
          <div className="ttp-panel-acts">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(c)}>
              <Pencil className="ic ic-sm" />
              Sửa lớp và môn
            </button>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Xoá lớp ${c.code}`} onClick={askDelete}>
              <Trash2 className="ic ic-sm" />
            </button>
          </div>
        )}
      </div>
      {readOnly && (
        <p className="tta-note">
          <Lock className="ic ic-xs" /> Kỳ {c.termCode} đã qua nên chỉ xem được. Lịch chỉ nhập cho kỳ hiện tại và kỳ tới.
        </p>
      )}

      <div className="seg ttp-tabs" role="tablist" aria-label="Lịch của lớp">
        <button type="button" role="tab" aria-selected={tab === 'week'} aria-pressed={tab === 'week'} onClick={() => setTab('week')}>
          <CalendarDays className="ic ic-sm" /> Lịch tuần
        </button>
        <button type="button" role="tab" aria-selected={tab === 'subjects'} aria-pressed={tab === 'subjects'} onClick={() => setTab('subjects')}>
          <BookOpen className="ic ic-sm" /> Môn học <span className="tta-n">{c.subjects.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'exams'} aria-pressed={tab === 'exams'} onClick={() => setTab('exams')}>
          <CalendarClock className="ic ic-sm" /> Lịch thi <span className="tta-n">{c.exams}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'people'} aria-pressed={tab === 'people'} onClick={() => setTab('people')}>
          <Users className="ic ic-sm" /> Sinh viên
        </button>
      </div>

      {tab === 'week' ? (
        <ClassWeek
          detail={data}
          readOnly={readOnly}
          onSubject={(id) => {
            setOpenSubject(id);
            setTab('subjects');
          }}
        />
      ) : tab === 'subjects' ? (
        c.subjects.length ? (
          <ul className="ttp-subjects">
            {c.subjects.map((s) => (
              <SubjectRow key={s.id} detail={data} subject={s} readOnly={readOnly} open={openSubject === s.id} onToggle={() => setOpenSubject((o) => (o === s.id ? null : s.id))} />
            ))}
            {!readOnly && (
              <li>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(c)}>
                  <Plus className="ic ic-sm" />
                  Thêm hoặc bỏ môn của lớp
                </button>
              </li>
            )}
          </ul>
        ) : (
          <EmptyBlock
            icon={BookOpen}
            title={`Lớp ${c.code} chưa có môn`}
            text="Thêm các môn lớp học trong kỳ, rồi dán lịch cho từng môn."
            action={
              !readOnly && (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onEdit(c)}>
                  <Plus className="ic ic-sm" />
                  Thêm môn
                </button>
              )
            }
          />
        )
      ) : tab === 'people' ? (
        <ClassPeople detail={data} />
      ) : (
        <>
          <p className="tta-note ttp-exam-hint">
            Lịch thi giờ nhập theo môn, một lần cho mọi lớp.{' '}
            <button type="button" className="btn btn-ghost btn-sm" onClick={onExamsByTerm}>
              Mở Lịch thi theo môn
            </button>
          </p>
          <ClassExams detail={data} readOnly={readOnly} />
        </>
      )}
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

function SubjectRow({ detail, subject: s, readOnly, open, onToggle }: { detail: TimetableClassDetailDto; subject: TimetableClassSubjectDto; readOnly: boolean; open: boolean; onToggle: () => void }) {
  // "Dán lịch" opens the row straight on the paste box; "Link & buổi học" opens it on the list and the shared link.
  const [paste, setPaste] = useState(0);
  return (
    <li className={cn('ttp-subject', open && 'is-open')}>
      <div className="ttp-subject-bar">
      <button type="button" className="ttp-subject-head" aria-expanded={open} onClick={onToggle}>
        <span className="ttp-subject-code">{s.code}</span>
        <span className="ttp-subject-name">
          <b>{s.nameVi || s.name}</b>
          <small>
            {s.sessions ? `${s.sessions} buổi học · ${fmtDayMonth(s.firstDate!)} – ${fmtDayMonth(s.lastDate!)}` : 'Chưa có lịch học'}
            {s.exams ? ` · ${s.exams} buổi thi` : ''}
            {s.lecturers.length ? ` · GV ${s.lecturers.join(', ')}` : ''}
          </small>
        </span>
        <ChevronDown className="ic ic-sm ttp-subject-caret" aria-hidden />
      </button>
      {!readOnly && (
        <span className="ttp-subject-acts">
          <button
            type="button"
            className={cn('btn btn-sm', s.sessions ? 'btn-secondary' : 'btn-primary')}
            onClick={() => {
              setPaste((n) => n + 1);
              if (!open) onToggle();
            }}
          >
            <ClipboardPaste className="ic ic-sm" />
            {s.sessions ? 'Dán lại lịch' : 'Dán lịch'}
          </button>
          {s.sessions > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => !open && onToggle()}>
              <Link2 className="ic ic-sm" />
              Link & buổi học
            </button>
          )}
        </span>
      )}
      </div>
      {open && (
        <div className="ttp-subject-body">
          <SubjectSessions key={paste} detail={detail} subject={s} readOnly={readOnly} startPasting={paste > 0} />
        </div>
      )}
    </li>
  );
}

/* ─────────────────────────────── week grid ─────────────────────────────── */

function ClassWeek({ detail, readOnly, onSubject }: { detail: TimetableClassDetailDto; readOnly: boolean; onSubject: (subjectId: string) => void }) {
  const now = useNow();
  const narrow = useIsNarrow();
  const items = useMemo(() => toItems(detail.sessions, detail.exams, detail.settings), [detail]);
  const first = items[0]?.date;
  const last = items[items.length - 1]?.date;
  // Open on this week while the class is running, else on its first week.
  const [anchor, setAnchor] = useState(() => (first && last && (now.date < first || now.date > last) ? first : now.date));
  const [focus, setFocus] = useState(anchor);
  const [open, setOpen] = useState<CalItem | null>(null);
  const from = weekStart(anchor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const inWeek = items.filter((it) => it.date >= days[0] && it.date <= days[6]);
  const go = (d: string) => {
    setAnchor(d);
    setFocus(d);
  };
  const nextWith = items.find((it) => it.date > days[6])?.date;
  const prevWith = [...items].reverse().find((it) => it.date < days[0])?.date;

  if (!detail.class.subjects.length)
    return <EmptyBlock icon={BookOpen} title="Lớp chưa có môn" text="Thêm môn cho lớp, rồi dán lịch từng môn để xem lịch tuần." />;
  if (!items.length)
    return (
      <EmptyBlock
        icon={CalendarPlus}
        title="Lớp chưa có buổi nào"
        text={readOnly ? 'Kỳ này chỉ xem được.' : 'Mở tab Môn học và dán bảng điểm danh của từng môn từ FLM.'}
        action={
          !readOnly && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onSubject(detail.class.subjects[0].id)}>
              Dán lịch cho {detail.class.subjects[0].code}
            </button>
          )
        }
      />
    );

  return (
    <div className="tt-scope ttp-week">
      <div className="ttp-weeknav">
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Tuần trước" onClick={() => go(addDays(from, -7))}>
          <ChevronLeft className="ic ic-sm" />
        </button>
        <b>
          Tuần {fmtDayMonth(days[0])} – {fmtDayMonth(days[6])}
        </b>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Tuần sau" onClick={() => go(addDays(from, 7))}>
          <ChevronRight className="ic ic-sm" />
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => go(now.date)} disabled={days.includes(now.date)}>
          Tuần này
        </button>
        <span className="ttp-weeknav-sum">
          {inWeek.filter((i) => i.kind === 'class').length} buổi học
          {inWeek.some((i) => i.kind === 'exam') ? ` · ${inWeek.filter((i) => i.kind === 'exam').length} buổi thi` : ''}
        </span>
      </div>
      {inWeek.length === 0 ? (
        <div className="tta-empty">
          <CalendarDays className="ic" aria-hidden />
          <p>
            <b>Tuần này lớp không có buổi nào.</b>
            {nextWith ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => go(nextWith)}>
                Tới tuần có lịch tiếp theo ({fmtDayMonth(nextWith)})
              </button>
            ) : prevWith ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => go(prevWith)}>
                Về tuần có lịch gần nhất ({fmtDayMonth(prevWith)})
              </button>
            ) : null}
          </p>
        </div>
      ) : narrow ? (
        <>
          <DayStrip days={days} items={inWeek} now={now} focusDate={focus} setFocusDate={setFocus} onOpenDay={setFocus} holidays={detail.settings.holidays} />
          <Agenda date={focus} items={inWeek} now={now} onOpen={setOpen} holidays={detail.settings.holidays} />
        </>
      ) : (
        <WeekView days={days} items={inWeek} settings={detail.settings} now={now} focusDate={focus} setFocusDate={setFocus} onOpen={setOpen} onOpenDay={setFocus} />
      )}
      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} title={open ? `${open.code} · ${open.kind === 'exam' ? 'Buổi thi' : 'Buổi học'} ${fmtDate(open.date)}` : ''} description={open?.title}>
        {open &&
          (readOnly ? (
            <div className="tt-drawer-wrap">
              <ItemDetail it={open} now={now} settings={detail.settings} />
            </div>
          ) : open.session ? (
            <SessionEditor key={open.id} detail={detail} session={open.session} onDone={() => setOpen(null)} />
          ) : open.exam ? (
            <ExamEditor key={open.id} detail={detail} exam={open.exam} onDone={() => setOpen(null)} />
          ) : null)}
      </Sheet>
    </div>
  );
}

/* ─────────────────────────────── create / edit a class ─────────────────────────────── */

type PickedSubject = { id: string; code: string; name: string; nameVi: string };
type PlanOption = { code: string; subject?: PickedSubject };
type PlanEntry = { key: string; single?: PickedSubject; main?: PickedSubject; options?: PlanOption[] };
const toPicked = (s: PickedSubject): PickedSubject => ({ id: s.id, code: s.code, name: s.name, nameVi: s.nameVi });

function ClassForm({
  open,
  universityId,
  term,
  cls,
  onClose,
  onSaved,
}: {
  open: boolean;
  universityId: string;
  term: TimetableTermDto;
  cls?: TimetableClassDto;
  onClose: () => void;
  onSaved: (c: TimetableClassDto) => void;
}) {
  const toast = useToast();
  const create = useCreateClass();
  const update = useUpdateClass();
  const [code, setCode] = useState(cls?.code ?? '');
  const [majorId, setMajorId] = useState(cls?.major?.id ?? '');
  const [termNo, setTermNo] = useState<number | ''>(cls?.termNo ?? '');
  const [picked, setPicked] = useState<PickedSubject[]>(cls?.subjects.map((s) => ({ id: s.id, code: s.code, name: s.name, nameVi: s.nameVi })) ?? []);
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const [codeError, setCodeError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const majors = useMajorsAdmin(universityId);
  const major = majors.data?.find((m) => m.id === majorId);
  const curriculum = useCurriculumAdmin(majorId || undefined);
  const found = useSubjectsAdmin({ universityId, q: dq, page: 1, pageSize: 8 }, dq.length > 0);
  const fromCurriculum = useMemo(() => (curriculum.data && termNo ? curriculum.data.subjects.filter((s) => s.termNo === termNo) : []), [curriculum.data, termNo]);
  const pickedIds = new Set(picked.map((p) => p.id));
  // A curriculum term lists plain subjects and combos: a subject with alternatives (SE_GRA_ELE: EXE401, SEP490…)
  // or several subjects sharing a choice group. A class studies one option of each combo.
  const plan = useMemo(() => {
    const out: PlanEntry[] = [];
    const doneGroups = new Set<string>();
    for (const s of fromCurriculum) {
      const sub = toPicked(s);
      if (s.choiceGroup) {
        if (doneGroups.has(s.choiceGroup)) continue;
        doneGroups.add(s.choiceGroup);
        const members = fromCurriculum.filter((m) => m.choiceGroup === s.choiceGroup);
        const options: PlanOption[] = members.map((m) => ({ code: m.code, subject: toPicked(m) }));
        for (const m of members) for (const a of m.alternatives) if (!options.some((o) => o.code.toLowerCase() === a.toLowerCase())) options.push({ code: a });
        out.push(options.length > 1 ? { key: `g:${s.choiceGroup}`, main: sub, options } : { key: s.id, single: sub });
      } else if (s.alternatives.length) {
        out.push({ key: s.id, main: sub, options: [{ code: s.code, subject: sub }, ...s.alternatives.filter((a) => a.toLowerCase() !== s.code.toLowerCase()).map((code) => ({ code }))] });
      } else out.push({ key: s.id, single: sub });
    }
    return out;
  }, [fromCurriculum]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [taking, setTaking] = useState(false);
  const pickedCodes = new Set(picked.map((p) => p.code.toLowerCase()));
  const chosenOf = (e: PlanEntry) => choice[e.key] ?? e.options!.find((o) => pickedCodes.has(o.code.toLowerCase()))?.code ?? e.options![0].code;
  // Untick a subject (or pick "Không lấy" in a combo) when the class does not study it, e.g. SEP490_02 only takes SEP490.
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const skipped = (e: PlanEntry) => (e.single ? skip.has(e.key) : chosenOf(e) === '');
  const addable = plan.filter((e) => !skipped(e) && (e.single ? !pickedIds.has(e.single.id) : !pickedCodes.has(chosenOf(e).toLowerCase())));
  const take = async () => {
    setTaking(true);
    try {
      for (const e of addable) {
        if (e.single) add(e.single);
        else {
          const opt = e.options!.find((o) => o.code === chosenOf(e))!;
          add(opt.subject ?? (await ensureSubject({ universityId, code: opt.code, likeSubjectId: e.main!.id })));
        }
      }
    } catch (err) {
      toast.error('Chưa lấy được môn', toApiError(err).message);
    } finally {
      setTaking(false);
    }
  };
  const busy = create.isPending || update.isPending;

  const add = (s: PickedSubject) => setPicked((l) => (l.some((x) => x.id === s.id) ? l : [...l, { id: s.id, code: s.code, name: s.name, nameVi: s.nameVi }]));
  const remove = (id: string) => setPicked((l) => l.filter((x) => x.id !== id));
  const removedWithData = (cls?.subjects ?? []).filter((s) => !pickedIds.has(s.id) && (s.sessions || s.exams));

  const save = () => {
    const clean = code.replace(/\s+/g, '').toUpperCase();
    if (!clean) return setCodeError('Nhập mã lớp, ví dụ SE1903.');
    if (!/^[A-Z0-9_.-]+$/.test(clean)) return setCodeError('Mã lớp chỉ gồm chữ, số và dấu gạch, ví dụ SE1903 hoặc EXE201_G03.');
    const done = (c: TimetableClassDto) => (toast.success(cls ? `Đã lưu lớp ${c.code}` : `Đã thêm lớp ${c.code} vào kỳ ${c.termCode}`), onSaved(c));
    const fail = (e: unknown) => {
      const err = toApiError(e);
      if (err.fields?.code) setCodeError(err.fields.code);
      else toast.error(cls ? 'Chưa lưu được lớp' : 'Chưa thêm được lớp', err.message);
    };
    const subjectIds = picked.map((p) => p.id);
    if (!cls) return create.mutate({ universityId, termCode: term.code, code: clean, majorId: majorId || null, termNo: termNo || null, subjectIds }, { onSuccess: done, onError: fail });
    const run = () => update.mutateAsync({ id: cls.id, input: { code: clean, majorId: majorId || null, termNo: termNo || null, subjectIds } }, { onSuccess: done, onError: fail });
    if (removedWithData.length)
      return setConfirm({
        title: `Bỏ ${removedWithData.map((s) => s.code).join(', ')} khỏi lớp ${cls.code}?`,
        body: `Lịch của ${removedWithData.length > 1 ? 'các môn này' : 'môn này'} ở lớp ${cls.code} sẽ bị xoá: ${removedWithData.map((s) => `${s.code} ${s.sessions} buổi học, ${s.exams} buổi thi`).join('; ')}.`,
        confirmLabel: 'Bỏ môn và xoá lịch',
        run,
      });
    void run().catch(() => undefined);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="lg"
      title={cls ? `Sửa lớp ${cls.code}` : `Thêm lớp vào kỳ ${term.code}`}
      description={cls ? `Kỳ ${cls.termCode}. Đổi mã lớp sẽ đổi luôn mã trong lịch đã dán.` : 'Một lớp học nhiều môn trong kỳ. Chọn môn bằng tay, hoặc lấy theo ngành và kỳ thứ mấy trong chương trình.'}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Huỷ
          </button>
          <button type="button" className={cn('btn btn-primary', busy && 'is-loading')} onClick={save} disabled={busy}>
            {cls ? 'Lưu lớp' : `Thêm lớp${picked.length ? ` với ${picked.length} môn` : ''}`}
          </button>
        </>
      }
    >
      <div className="ttp-form">
        <label className="field">
          <span className="label">Mã lớp</span>
          <input
            className={cn('input ttp-code-input', codeError && 'is-invalid')}
            value={code}
            placeholder="SE1903"
            maxLength={40}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              setCodeError(null);
            }}
            aria-invalid={Boolean(codeError)}
            aria-describedby="ttp-code-hint"
          />
          <small id="ttp-code-hint" className={cn('se-hint', codeError && 'is-error')}>
            {codeError ?? 'Như trên FAP: SE1903, EL1901, EXE201_G03…'}
          </small>
        </label>

        <fieldset className="ttp-curr">
          <legend>
            <Sparkles className="ic ic-xs" /> Lấy môn theo chương trình
          </legend>
          <div className="ttp-curr-row">
            <label className="field">
              <span className="label">Ngành</span>
              <Picker className="select" value={majorId} onChange={(e) => (setMajorId(e.target.value), setTermNo(''))}>
                <option value="">Không chọn</option>
                {majors.data?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} · {m.nameVi}
                  </option>
                ))}
              </Picker>
            </label>
            <label className="field">
              <span className="label">Kỳ thứ</span>
              <Picker className="select" value={termNo} disabled={!major} onChange={(e) => setTermNo(e.target.value ? Number(e.target.value) : '')}>
                <option value="">—</option>
                {Array.from({ length: major?.termCount ?? 9 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    Kỳ {n}
                  </option>
                ))}
              </Picker>
            </label>
            <button type="button" className={cn('btn btn-secondary', taking && 'is-loading')} disabled={!addable.length || taking} onClick={() => void take()}>
              <Plus className="ic ic-sm" />
              {!majorId || !termNo ? 'Lấy môn' : curriculum.isLoading ? 'Đang tải…' : addable.length ? `Lấy ${addable.length} môn` : plan.length ? 'Đã lấy đủ' : 'Kỳ này chưa có môn'}
            </button>
          </div>
          {plan.some((e) => e.single) && (
            <div className="ttp-combo ttp-singles">
              <span className="ttp-combo-head">Môn trong kỳ: bỏ chọn môn lớp không học.</span>
              <div className="ttp-combo-opts">
                {plan
                  .filter((e) => e.single)
                  .map((e) => (
                    <label key={e.key} className={cn('ttp-opt', !skip.has(e.key) && 'is-on')}>
                      <input
                        type="checkbox"
                        checked={!skip.has(e.key)}
                        onChange={() =>
                          setSkip((cur) => {
                            const n = new Set(cur);
                            if (n.has(e.key)) n.delete(e.key);
                            else n.add(e.key);
                            return n;
                          })
                        }
                      />
                      {e.single!.code}
                    </label>
                  ))}
              </div>
            </div>
          )}
          {plan.some((e) => e.options) && (
            <div className="ttp-combos">
              {plan
                .filter((e) => e.options)
                .map((e) => (
                  <div key={e.key} className="ttp-combo" role="radiogroup" aria-label={`${e.main!.code}: lớp học môn nào`}>
                    <span className="ttp-combo-head">
                      <b>{e.main!.code}</b> có môn thay thế. Lớp học môn nào?
                    </span>
                    <div className="ttp-combo-opts">
                      {e.options!.map((o, k) => (
                        <label key={o.code} className={cn('ttp-opt', chosenOf(e) === o.code && 'is-on')}>
                          <input type="radio" name={`combo-${e.key}`} checked={chosenOf(e) === o.code} onChange={() => setChoice((c) => ({ ...c, [e.key]: o.code }))} />
                          {o.code}
                          {k === 0 && <small>môn chính</small>}
                        </label>
                      ))}
                      <label className={cn('ttp-opt is-skip', chosenOf(e) === '' && 'is-on')}>
                        <input type="radio" name={`combo-${e.key}`} checked={chosenOf(e) === ''} onChange={() => setChoice((c) => ({ ...c, [e.key]: '' }))} />
                        Không lấy
                      </label>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </fieldset>

        <div className="field">
          <span className="label">
            Môn của lớp <span className="tta-n">{picked.length}</span>
          </span>
          {picked.length ? (
            <ul className="ttp-picked">
              {picked.map((p) => {
                const had = cls?.subjects.find((s) => s.id === p.id);
                return (
                  <li key={p.id}>
                    <b>{p.code}</b>
                    <span>{p.nameVi || p.name}</span>
                    {had && (had.sessions || had.exams) ? (
                      <small>
                        {had.sessions} buổi học · {had.exams} buổi thi
                      </small>
                    ) : null}
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Bỏ ${p.code}`} onClick={() => remove(p.id)}>
                      <X className="ic ic-sm" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="se-hint">Chưa có môn. Lấy theo chương trình ở trên hoặc tìm môn bên dưới.</p>
          )}
          {removedWithData.length > 0 && (
            <p className="tta-note is-error">
              Bỏ {removedWithData.map((s) => s.code).join(', ')} sẽ xoá lịch đã dán của môn đó ở lớp này.
            </p>
          )}
        </div>

        <div className="field ttp-find">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm môn theo mã hoặc tên để thêm" />
          {dq && (
            <ul className="ttp-found" aria-live="polite">
              {found.isLoading ? (
                <li className="se-hint">Đang tìm…</li>
              ) : found.data?.items.length ? (
                found.data.items.map((s) => (
                  <li key={s.id}>
                    <button type="button" disabled={pickedIds.has(s.id)} onClick={() => (add(s), setQ(''))}>
                      <b>{s.code}</b>
                      <span>{s.nameVi || s.name}</span>
                      {pickedIds.has(s.id) ? <small>Đã có</small> : <Plus className="ic ic-sm" />}
                    </button>
                  </li>
                ))
              ) : (
                <li className="se-hint">Không thấy môn “{dq}”.</li>
              )}
            </ul>
          )}
        </div>
      </div>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </Sheet>
  );
}
