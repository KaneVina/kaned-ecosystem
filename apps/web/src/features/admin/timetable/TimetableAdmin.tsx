import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CalendarPlus, Check, ClipboardPaste, Link2, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  WEEKDAY_LONG,
  dateTermProblem,
  examFormLabel,
  examKey,
  examTypeLabel,
  fmtDate,
  fmtRange,
  parseExamsPaste,
  parseRoom,
  parseSessionsPaste,
  parseTimeRange,
  roomLongLabel,
  sessionKey,
  slotFor,
  weekdayIndex,
  type ClassSessionDto,
  type ExamDraft,
  type ExamSessionDto,
  type ImportMode,
  type PasteIssue,
  type SessionDraft,
  type TimetableClassDetailDto,
  type TimetableClassSubjectDto,
  type TimetableImportResult,
  type TimetableSettings,
} from '@kaned/shared';
import { cn } from '@/lib/cn';
import { toApiError } from '@/lib/api';
import { useToast } from '@/providers/ToastProvider';
import { useDeleteExam, useDeleteSession, useImportExamsTo, useImportSessions, useSaveExamTo, useSaveLecturerLink, useSaveSession, useUndoImport } from './api';
import { Picker } from '@/components/ui/Picker';

/** Where exams are saved and how the scope reads in sentences: a class by default, or a term's whole subjects. */
export const ExamTarget = createContext<{ url: string; label: string } | null>(null);
const useExamTarget = (d: TimetableClassDetailDto) => useContext(ExamTarget) ?? { url: `/classes/${d.class.id}/exams`, label: `lớp ${d.class.code}` };

/*
 * The pieces of a class's timetable on the admin page: paste a subject's session table from FLM, paste the
 * class's exam table from FAP, check the preview, save; then edit or delete any row by hand. Saving can be
 * undone from the toast. Every row must be this class, on a day of its term.
 */

/* ─────────────────────────────── shared bits ─────────────────────────────── */

const minToText = (s: number | null, e: number | null) => (s !== null && e !== null ? fmtRange(s, e) : '');
type RowStatus = 'new' | 'update' | 'same';
const STATUS_TEXT: Record<RowStatus, string> = { new: 'Mới', update: 'Cập nhật', same: 'Đã có, không đổi' };
const subjectLabel = (s: { code: string; nameVi?: string; name: string }) => `${s.code} · ${s.nameVi || s.name}`;

function IssueList({ issues }: { issues: PasteIssue[] }) {
  if (!issues.length) return null;
  return (
    <ul className="tta-issues">
      {issues.map((i, k) => (
        <li key={k} className={i.level === 'error' ? 'is-error' : 'is-warn'}>
          <AlertTriangle className="ic ic-xs" aria-hidden />
          {i.message}
        </li>
      ))}
    </ul>
  );
}

export function useUndoToast() {
  const toast = useToast();
  const undo = useUndoImport();
  return (title: string, r: TimetableImportResult | { batchId: string }, description?: string) =>
    toast.toast({
      tone: 'success',
      title,
      description,
      duration: 9000,
      action: {
        label: 'Hoàn tác',
        onClick: () =>
          undo.mutate(r.batchId, {
            onSuccess: () => toast.info('Đã hoàn tác'),
            onError: (e) => toast.error('Không hoàn tác được', toApiError(e).message),
          }),
      },
    });
}

const summary = (r: TimetableImportResult) =>
  [r.added && `thêm ${r.added}`, r.updated && `cập nhật ${r.updated}`, r.unchanged && `${r.unchanged} không đổi`, r.removed && `bỏ ${r.removed}`].filter(Boolean).join(' · ') || 'Không có thay đổi';

function PasteBox({ id, label, placeholder, value, onChange, foot }: { id: string; label: string; placeholder: string; value: string; onChange: (v: string) => void; foot: ReactNode }) {
  return (
    <div className="ase-paste">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <textarea id={id} className="textarea" rows={5} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} autoFocus />
      <div className="ase-paste-foot">{foot}</div>
    </div>
  );
}

function ModePick({ mode, onChange, what }: { mode: ImportMode; onChange: (m: ImportMode) => void; what: string }) {
  return (
    <fieldset className="tta-mode">
      <legend className="sr-only">Cách lưu</legend>
      <label className={cn('tta-mode-opt', mode === 'merge' && 'is-on')}>
        <input type="radio" name={`mode-${what}`} checked={mode === 'merge'} onChange={() => onChange('merge')} />
        <span>
          <b>Thêm và cập nhật</b>
          <small>Giữ các buổi đã nhập trước; buổi trùng ngày giờ được cập nhật.</small>
        </span>
      </label>
      <label className={cn('tta-mode-opt', mode === 'replace' && 'is-on')}>
        <input type="radio" name={`mode-${what}`} checked={mode === 'replace'} onChange={() => onChange('replace')} />
        <span>
          <b>Thay lịch đã nhập trước</b>
          <small>Buổi nào của {what} không còn trong bảng mới sẽ bị bỏ.</small>
        </span>
      </label>
    </fieldset>
  );
}

const termIssue = (date: string | null, d: TimetableClassDetailDto): PasteIssue[] => {
  if (!date) return [];
  const p = dateTermProblem(date, d.class.termCode, d.terms);
  return p ? [{ level: 'error', field: 'date', message: p }] : [];
};

function TimeCell({ start, end, slots, label, onChange }: { start: number | null; end: number | null; slots: TimetableSettings; label: string; onChange: (t: { start: number; end: number } | null) => void }) {
  const [text, setText] = useState(minToText(start, end));
  const slot = start !== null && end !== null ? slotFor(start, end, slots.slots) : null;
  return (
    <div className="tta-time">
      <input
        className={cn('input input-sm', start === null && 'is-invalid')}
        value={text}
        aria-label={label}
        placeholder="09:30 - 11:45"
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseTimeRange(e.target.value, slots.slots));
        }}
      />
      {start !== null && end !== null && slots.slots.length > 0 && <small className="tta-sub">{slot ? `Slot ${slot}` : 'Ngoài slot'}</small>}
    </div>
  );
}

function RoomCell({ value, settings, label, onChange }: { value: string | null; settings: TimetableSettings; label: string; onChange: (v: string | null) => void }) {
  const room = parseRoom(value, settings);
  return (
    <div>
      <input className="input input-sm tta-code" value={value ?? ''} aria-label={label} placeholder="Trống" onChange={(e) => onChange(e.target.value.trim() || null)} />
      <small className="tta-sub">{room ? roomLongLabel(room) : 'Chưa có phòng'}</small>
    </div>
  );
}

export function RoomText({ room, settings }: { room: string | null; settings: TimetableSettings }) {
  const r = parseRoom(room, settings);
  if (!r) return <span className="tta-room is-none">Chưa có phòng</span>;
  return (
    <span className={cn('tta-room', r.online && 'is-online')} title={roomLongLabel(r)}>
      {r.online ? 'Online' : r.code}
      <span className="sr-only"> ({roomLongLabel(r)})</span>
    </span>
  );
}

/* ─────────────────────────── a subject's class sessions ─────────────────────────── */

type SessionRowDraft = SessionDraft & { uid: string };

const SESSION_PLACEHOLDER = '#\tNgày học\tSlot học\tPhòng\tGiảng viên\tLớp học\tTrạng thái\tGhi chú\n1\tThứ Ba 23/02/2027\t09:30 - 11:45\tA506\tKieuNTT10\tSE1903\tChưa điểm danh\t-';

/** One subject of the class: paste its session table, see and edit its sessions. */
export function SubjectSessions({ detail, subject, readOnly, startPasting }: { detail: TimetableClassDetailDto; subject: TimetableClassSubjectDto; readOnly: boolean; startPasting?: boolean }) {
  const cls = detail.class;
  const toast = useToast();
  const undoToast = useUndoToast();
  const save = useImportSessions();
  const [pasting, setPasting] = useState(Boolean(startPasting));
  const [text, setText] = useState('');
  const [rows, setRows] = useState<SessionRowDraft[]>([]);
  const [parsedMeta, setParsedMeta] = useState<{ ignored: string[]; problems: string[]; headerFound: boolean } | null>(null);
  const [mode, setMode] = useState<ImportMode>('merge');
  const [adding, setAdding] = useState(false);
  const sessions = useMemo(() => detail.sessions.filter((s) => s.subject.id === subject.id), [detail.sessions, subject.id]);
  // The link a subject's sessions open with: one per lecturer, changeable here at any time.
  const savedLecturers = useMemo(() => [...new Set(sessions.map((s) => s.lecturer?.code).filter(Boolean) as string[])], [sessions]);

  const read = (t: string) => {
    setText(t);
    const r = parseSessionsPaste(t, detail.settings.slots);
    // FLM's table is one class's; a row without a class is this class.
    setRows(r.rows.map((x, i) => ({ ...x, classCode: x.classCode ?? cls.code, uid: `${i}-${x.row}` })));
    setParsedMeta(t.trim() ? { ignored: r.ignored, problems: r.problems, headerFound: r.headerFound } : null);
  };

  const existing = useMemo(() => new Map(sessions.map((s) => [sessionKey({ classCode: s.classCode, date: s.date, start: s.start }), s])), [sessions]);
  const checked = useMemo(() => {
    const seen = new Map<string, number>();
    for (const r of rows) seen.set(sessionKey(r), (seen.get(sessionKey(r)) ?? 0) + 1);
    return rows.map((r) => {
      const issues: PasteIssue[] = [...r.issues.filter((i) => i.level === 'warning'), ...termIssue(r.date, detail)];
      if (!r.date) issues.push({ level: 'error', field: 'date', message: 'Thiếu ngày học.' });
      if (r.start === null || r.end === null) issues.push({ level: 'error', field: 'time', message: 'Giờ học chưa đúng, ví dụ 09:30 - 11:45.' });
      if (r.classCode && r.classCode !== cls.code) issues.push({ level: 'error', message: `Dòng này là lớp ${r.classCode}, không phải lớp ${cls.code}.` });
      const key = sessionKey(r);
      if ((seen.get(key) ?? 0) > 1) issues.push({ level: 'warning', message: 'Trùng ngày và giờ với một dòng khác trong bảng; chỉ dòng cuối được lưu.' });
      const old = existing.get(key);
      const status: RowStatus = !old ? 'new' : old.end === r.end && old.room === r.room && (old.lecturer?.code ?? null) === r.lecturerCode && old.note === r.note ? 'same' : 'update';
      return { r, issues, status, dup: (seen.get(key) ?? 0) > 1 };
    });
  }, [rows, existing, detail, cls.code]);
  const errors = checked.filter((c) => c.issues.some((i) => i.level === 'error')).length;
  const warnings = checked.filter((c) => c.issues.some((i) => i.level === 'warning')).length;
  const lecturerCodes = [...new Set(rows.map((r) => r.lecturerCode).filter(Boolean) as string[])];

  const patch = (uid: string, p: Partial<SessionRowDraft>) => setRows((l) => l.map((r) => (r.uid === uid ? { ...r, ...p, issues: r.issues.filter((i) => !Object.keys(p).some((k) => i.field === k || (k === 'start' && i.field === 'time'))) } : r)));

  const submit = () =>
    save.mutate(
      {
        subjectId: subject.id,
        classId: cls.id,
        mode,
        rows: rows.map((r) => ({ date: r.date!, start: r.start!, end: r.end!, room: r.room, lecturerCode: r.lecturerCode, classCode: cls.code, note: r.note })),
      },
      {
        onSuccess: (res) => {
          undoToast(`Đã lưu lịch ${subject.code} lớp ${cls.code}`, res, summary(res));
          read('');
          setPasting(false);
        },
        onError: (e) => toast.error('Chưa lưu được lịch học', toApiError(e).message),
      },
    );

  return (
    <div className="tta-pane">
      {!readOnly && (
        <div className="ase-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPasting((p) => !p)} aria-expanded={pasting}>
            <ClipboardPaste className="ic ic-sm" />
            Dán bảng từ FLM
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding(true)} disabled={adding}>
            <Plus className="ic ic-sm" />
            Thêm buổi học
          </button>
        </div>
      )}

      {!readOnly && !pasting && savedLecturers.length > 0 && <LecturerLinks codes={savedLecturers} detail={detail} />}

      {pasting && (
        <div className="tta-import">
          <PasteBox
            id={`tt-sessions-${subject.id}`}
            label={`Copy bảng điểm danh của ${subject.code} lớp ${cls.code} trên FLM (cả dòng tiêu đề) rồi dán vào đây`}
            placeholder={SESSION_PLACEHOLDER}
            value={text}
            onChange={read}
            foot={
              <span>
                {!text.trim()
                  ? 'Cột dùng: Ngày học, Slot học, Phòng, Giảng viên, Lớp học, Ghi chú. Cột # và Trạng thái được bỏ qua.'
                  : rows.length
                    ? `Đọc được ${rows.length} buổi học${parsedMeta?.ignored.length ? ` · đã bỏ cột ${parsedMeta.ignored.join(', ')}` : ''}${parsedMeta && !parsedMeta.headerFound ? ' · không thấy dòng tiêu đề, đọc theo thứ tự cột của FLM' : ''}`
                    : 'Chưa đọc được dòng nào. Kiểm tra lại bảng đã copy.'}
              </span>
            }
          />
          {parsedMeta?.problems.map((p) => (
            <p key={p} className="tta-note is-error" role="alert">
              {p}
            </p>
          ))}
          {rows.length > 0 && (
            <>
              <div className="tta-sum" aria-live="polite">
                <span className="tta-badge">{rows.length} dòng</span>
                {errors > 0 && <span className="tta-badge is-error">{errors} dòng lỗi</span>}
                {warnings > 0 && <span className="tta-badge is-warn">{warnings} cảnh báo</span>}
                <span className="tta-badge is-new">{checked.filter((c) => c.status === 'new').length} mới</span>
                {checked.some((c) => c.status !== 'new') && <span className="tta-badge">{checked.filter((c) => c.status !== 'new').length} đã có</span>}
              </div>
              <div className="tta-table-wrap">
                <table className="tta-table">
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Ngày học</th>
                      <th scope="col">Giờ</th>
                      <th scope="col">Phòng</th>
                      <th scope="col">Giảng viên</th>
                      <th scope="col">Ghi chú</th>
                      <th scope="col">Trạng thái</th>
                      <th scope="col">
                        <span className="sr-only">Bỏ dòng</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {checked.map(({ r, issues, status, dup }, i) => (
                      <tr key={r.uid} className={cn(issues.some((x) => x.level === 'error') && 'is-error', dup && 'is-dup')}>
                        <td className="tta-num">{i + 1}</td>
                        <td>
                          <input className="input input-sm" type="date" value={r.date ?? ''} aria-label={`Ngày học dòng ${i + 1}`} onChange={(e) => patch(r.uid, { date: e.target.value || null })} />
                          {r.date && <small className="tta-sub">{WEEKDAY_LONG[weekdayIndex(r.date)]}</small>}
                        </td>
                        <td>
                          <TimeCell start={r.start} end={r.end} slots={detail.settings} label={`Giờ học dòng ${i + 1}`} onChange={(t) => patch(r.uid, { start: t?.start ?? null, end: t?.end ?? null })} />
                        </td>
                        <td>
                          <RoomCell value={r.room} settings={detail.settings} label={`Phòng dòng ${i + 1}`} onChange={(v) => patch(r.uid, { room: v })} />
                        </td>
                        <td>
                          <input className="input input-sm" value={r.lecturerCode ?? ''} aria-label={`Giảng viên dòng ${i + 1}`} onChange={(e) => patch(r.uid, { lecturerCode: e.target.value.trim() || null })} />
                        </td>
                        <td>
                          <input className="input input-sm" value={r.note ?? ''} aria-label={`Ghi chú dòng ${i + 1}`} onChange={(e) => patch(r.uid, { note: e.target.value || null })} />
                        </td>
                        <td>
                          <span className={cn('tta-status', `is-${status}`)}>{STATUS_TEXT[status]}</span>
                          <IssueList issues={issues} />
                        </td>
                        <td>
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Bỏ dòng ${i + 1}`} onClick={() => setRows((l) => l.filter((x) => x.uid !== r.uid))}>
                            <X className="ic ic-sm" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {lecturerCodes.length > 0 && <LecturerLinks codes={lecturerCodes} detail={detail} />}
              <ModePick mode={mode} onChange={setMode} what={`${subject.code} lớp ${cls.code}`} />
              <div className="tta-foot">
                <span>{errors ? `Sửa hoặc bỏ ${errors} dòng lỗi trước khi lưu.` : 'Dán lại cùng một bảng sẽ không tạo buổi trùng.'}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => (read(''), setPasting(false))}>
                  Huỷ
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={!!errors || save.isPending} onClick={submit}>
                  {save.isPending ? 'Đang lưu…' : `Lưu ${rows.length} buổi học`}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <SessionList detail={detail} subject={subject} sessions={sessions} readOnly={readOnly} adding={adding} onAdded={() => setAdding(false)} />
    </div>
  );
}

function LecturerLinks({ codes, detail }: { codes: string[]; detail: TimetableClassDetailDto }) {
  const save = useSaveLecturerLink(detail.class.universityId);
  const toast = useToast();
  const known = new Map(detail.lecturerLinks.map((l) => [l.code.toLowerCase(), l]));
  return (
    <div className="tta-links">
      <h5>
        <Link2 className="ic ic-xs" />
        Link vào học chung
      </h5>
      <p className="se-hint">Mỗi giảng viên dạy qua một link (Meet, Teams, Zoom): mọi buổi của họ mở link này. Buổi nào khác link thì bấm sửa buổi đó và điền link riêng.</p>
      {codes.map((c) => {
        const cur = known.get(c.toLowerCase());
        return (
          <label key={c} className="tta-link-row">
            <span className="tta-code">{cur?.lecturer?.name ? `${c} · ${cur.lecturer.name}` : c}</span>
            <input
              className="input input-sm"
              type="url"
              inputMode="url"
              placeholder="https://meet.google.com/…"
              defaultValue={cur?.url ?? ''}
              onBlur={(e) => {
                const url = e.target.value.trim() || null;
                if (url === (cur?.url ?? null)) return;
                if (url && !/^https?:\/\//i.test(url)) return void toast.error('Link chưa đúng', 'Link phải bắt đầu bằng http:// hoặc https://');
                save.mutate({ code: c, url }, { onSuccess: () => toast.success(url ? `Đã lưu link của ${c}` : `Đã bỏ link của ${c}`), onError: (er) => toast.error('Chưa lưu được link', toApiError(er).message) });
              }}
            />
          </label>
        );
      })}
    </div>
  );
}

function SessionList({
  detail,
  subject,
  sessions,
  readOnly,
  adding,
  onAdded,
}: {
  detail: TimetableClassDetailDto;
  subject: TimetableClassSubjectDto;
  sessions: ClassSessionDto[];
  readOnly: boolean;
  adding: boolean;
  onAdded: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const del = useDeleteSession();
  const undoToast = useUndoToast();
  const toast = useToast();
  if (!sessions.length && !adding)
    return (
      <div className="tta-empty">
        <CalendarPlus className="ic" aria-hidden />
        <p>
          <b>
            {subject.code} chưa có lịch học ở lớp {detail.class.code}.
          </b>
          {readOnly ? 'Kỳ này chỉ xem được.' : 'Dán bảng điểm danh của lớp từ FLM để tạo nhanh, hoặc thêm từng buổi.'}
        </p>
      </div>
    );
  return (
    <div className="tta-list">
      {adding && <SessionEditor detail={detail} subjectId={subject.id} onDone={onAdded} />}
      <ul>
        {sessions.map((s, i) =>
          editing === s.id ? (
            <li key={s.id}>
              <SessionEditor detail={detail} subjectId={subject.id} session={s} onDone={() => setEditing(null)} />
            </li>
          ) : (
            <li key={s.id} className="tta-item">
              <span className="tta-when">
                <b>
                  <span className="tta-idx">{i + 1}</span>
                  {fmtDate(s.date)}
                </b>
                <small>{WEEKDAY_LONG[weekdayIndex(s.date)]}</small>
              </span>
              <span className="tta-time-chip">
                {fmtRange(s.start, s.end)}
                <small>{slotFor(s.start, s.end, detail.settings.slots) ? `Slot ${slotFor(s.start, s.end, detail.settings.slots)}` : 'Ngoài slot'}</small>
              </span>
              <RoomText room={s.room} settings={detail.settings} />
              <span className="tta-lect">{s.lecturer ? (s.lecturer.name ? `${s.lecturer.code} · ${s.lecturer.name}` : s.lecturer.code) : '—'}</span>
              <span className="tta-extra">
                {s.linkOverride && (
                  <span className="tta-chip" title={s.linkOverride}>
                    <Link2 className="ic ic-xs" /> Link riêng
                  </span>
                )}
                {s.note && <span className="tta-note-text">{s.note}</span>}
              </span>
              {!readOnly && (
                <span className="tta-acts">
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Sửa buổi ${fmtDate(s.date)}`} onClick={() => setEditing(s.id)}>
                    <Pencil className="ic ic-sm" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm"
                    aria-label={`Xoá buổi ${fmtDate(s.date)}`}
                    onClick={() => del.mutate(s.id, { onSuccess: (r) => undoToast('Đã xoá buổi học', r, `${subject.code} · ${fmtDate(s.date)}`), onError: (e) => toast.error('Chưa xoá được', toApiError(e).message) })}
                  >
                    <Trash2 className="ic ic-sm" />
                  </button>
                </span>
              )}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

/** Add or edit one session of the class; without a subject it asks which one. */
export function SessionEditor({ detail, subjectId, session, onDone }: { detail: TimetableClassDetailDto; subjectId?: string; session?: ClassSessionDto; onDone: () => void }) {
  const save = useSaveSession(detail.class.id);
  const toast = useToast();
  const subjects = detail.class.subjects;
  const [d, setD] = useState({
    subjectId: session?.subject.id ?? subjectId ?? subjects[0]?.id ?? '',
    date: session?.date ?? '',
    time: session ? fmtRange(session.start, session.end) : '',
    room: session?.room ?? '',
    lecturerCode: session?.lecturer?.code ?? '',
    note: session?.note ?? '',
    link: session?.linkOverride ?? '',
  });
  const t = parseTimeRange(d.time, detail.settings.slots);
  const problem = d.date ? dateTermProblem(d.date, detail.class.termCode, detail.terms) : null;
  const ok = Boolean(d.subjectId && d.date && t) && !problem;
  const submit = () =>
    t &&
    save.mutate(
      {
        id: session?.id,
        subjectId: d.subjectId,
        input: { date: d.date, start: t.start, end: t.end, room: d.room || null, lecturerCode: d.lecturerCode || null, classCode: detail.class.code, note: d.note || null, link: d.link || null },
      },
      { onSuccess: () => (toast.success(session ? 'Đã lưu buổi học' : 'Đã thêm buổi học'), onDone()), onError: (e) => toast.error('Chưa lưu được', toApiError(e).message) },
    );
  const f = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) });
  return (
    <form
      className="tta-edit"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) submit();
      }}
    >
      {!subjectId && !session && (
        <label className="is-wide">
          <span>Môn</span>
          <Picker className="select select-sm" required {...f('subjectId')}>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {subjectLabel(s)}
              </option>
            ))}
          </Picker>
        </label>
      )}
      <label>
        <span>Ngày học</span>
        <input className="input input-sm" type="date" required {...f('date')} />
      </label>
      <label>
        <span>Giờ</span>
        <input className={cn('input input-sm', d.time && !t && 'is-invalid')} placeholder="09:30 - 11:45 hoặc Slot 2" required {...f('time')} />
      </label>
      <label>
        <span>Phòng</span>
        <input className="input input-sm" placeholder="A506, ON13 hoặc để trống" {...f('room')} />
      </label>
      <label>
        <span>Giảng viên</span>
        <input className="input input-sm" placeholder="Mã, ví dụ KieuNTT10" {...f('lecturerCode')} />
      </label>
      <label className="is-wide">
        <span>Link riêng cho buổi này</span>
        <input className="input input-sm" type="url" placeholder="Để trống để dùng link của giảng viên" {...f('link')} />
      </label>
      <label className="is-wide">
        <span>Ghi chú</span>
        <input className="input input-sm" {...f('note')} />
      </label>
      {problem && (
        <p className="tta-note is-error is-wide" role="alert">
          {problem}
        </p>
      )}
      <div className="tta-edit-foot is-wide">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
          Huỷ
        </button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={!ok || save.isPending}>
          <Check className="ic ic-sm" />
          {session ? 'Lưu buổi học' : 'Thêm buổi học'}
        </button>
      </div>
    </form>
  );
}

/* ─────────────────────────────────── exams ─────────────────────────────────── */

type ExamRowDraft = ExamDraft & { uid: string; subjectId: string | null };

const EXAM_PLACEHOLDER = 'Ngày\tThời gian\tPhòng\tMôn thi\tHình thức thi\tLoại thi\tNgày công bố điểm\tGhi chú điểm danh\tGhi chú\n06/12/2026\t12h50-15h00\tG204\tPMG201c - Quản trị dự án\tPractical_Exam\tFE\t11/12/2026';

/** The class's exam table from FAP: one paste for all its subjects, matched by the "Môn thi" column. */
export function ClassExams({ detail, readOnly }: { detail: TimetableClassDetailDto; readOnly: boolean }) {
  const cls = detail.class;
  const toast = useToast();
  const undoToast = useUndoToast();
  const target = useExamTarget(detail);
  const save = useImportExamsTo(target.url);
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [rows, setRows] = useState<ExamRowDraft[]>([]);
  const [meta, setMeta] = useState<{ problems: string[]; headerFound: boolean } | null>(null);
  const [mode, setMode] = useState<ImportMode>('merge');
  const [adding, setAdding] = useState(false);
  const byCode = useMemo(() => new Map(cls.subjects.map((s) => [s.code.toLowerCase(), s])), [cls.subjects]);

  const read = (t: string) => {
    setText(t);
    const r = parseExamsPaste(t);
    const only = cls.subjects.length === 1 ? cls.subjects[0].id : null;
    setRows(r.rows.map((x, i) => ({ ...x, uid: `${i}-${x.row}`, subjectId: (x.subjectCode && byCode.get(x.subjectCode.toLowerCase())?.id) || (!x.subjectCode ? only : null) })));
    setMeta(t.trim() ? { problems: r.problems, headerFound: r.headerFound } : null);
  };
  const ekey = (subjectId: string | null, r: { date: string | null; start: number | null; form: string | null; examType: string | null }) => `${subjectId}|${examKey(r)}`;
  const existing = useMemo(() => new Map(detail.exams.map((e) => [ekey(e.subject.id, { date: e.date, start: e.start, form: e.form, examType: e.examType }), e])), [detail.exams]);
  const checked = useMemo(() => {
    const seen = new Map<string, number>();
    for (const r of rows) seen.set(ekey(r.subjectId, r), (seen.get(ekey(r.subjectId, r)) ?? 0) + 1);
    return rows.map((r) => {
      const issues: PasteIssue[] = [...r.issues, ...termIssue(r.date, detail)];
      if (!r.date) issues.push({ level: 'error', field: 'date', message: 'Thiếu ngày thi.' });
      if (r.start === null || r.end === null) issues.push({ level: 'error', field: 'time', message: 'Giờ thi chưa đúng, ví dụ 12h50-15h00.' });
      if (!r.subjectId)
        issues.push({ level: 'error', field: 'subjectId', message: r.subjectCode ? `Môn ${r.subjectCode} chưa có trong ${target.label}: thêm môn vào lớp hoặc chọn môn khác.` : 'Chọn môn cho dòng này.' });
      const key = ekey(r.subjectId, r);
      if ((seen.get(key) ?? 0) > 1) issues.push({ level: 'warning', message: 'Trùng một dòng khác trong bảng; chỉ dòng cuối được lưu.' });
      const old = existing.get(key);
      const status: RowStatus = !old ? 'new' : old.end === r.end && old.room === r.room && old.gradeDate === r.gradeDate && old.note === r.note && old.attendanceNote === r.attendanceNote ? 'same' : 'update';
      return { r, issues: dedupeIssues(issues), status, dup: (seen.get(key) ?? 0) > 1 };
    });
  }, [rows, existing, detail, target.label]);
  const errors = checked.filter((c) => c.issues.some((i) => i.level === 'error')).length;
  const warnings = checked.filter((c) => c.issues.some((i) => i.level === 'warning')).length;
  const patch = (uid: string, p: Partial<ExamRowDraft>) => setRows((l) => l.map((r) => (r.uid === uid ? { ...r, ...p, issues: r.issues.filter((i) => !Object.keys(p).some((k) => i.field === k || (k === 'start' && i.field === 'time'))) } : r)));

  const submit = () =>
    save.mutate(
      {
        mode,
        rows: rows.map((r) => ({
          subjectId: r.subjectId!,
          date: r.date!,
          start: r.start!,
          end: r.end!,
          room: r.room,
          form: r.form ?? '',
          examType: r.examType ?? '',
          gradeDate: r.gradeDate,
          attendanceNote: r.attendanceNote,
          note: r.note,
        })),
      },
      {
        onSuccess: (res) => {
          undoToast(`Đã lưu lịch thi ${target.label}`, res, summary(res));
          read('');
          setPasting(false);
        },
        onError: (e) => toast.error('Chưa lưu được lịch thi', toApiError(e).message),
      },
    );

  return (
    <div className="tta-pane">
      {!readOnly && (
        <div className="ase-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPasting((p) => !p)} aria-expanded={pasting} disabled={!cls.subjects.length}>
            <ClipboardPaste className="ic ic-sm" />
            Dán bảng lịch thi từ FAP
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding(true)} disabled={adding || !cls.subjects.length}>
            <Plus className="ic ic-sm" />
            Thêm buổi thi
          </button>
        </div>
      )}

      {pasting && (
        <div className="tta-import">
          <PasteBox
            id={`tt-exams-${cls.id}`}
            label={`Copy bảng lịch thi (${target.label}) trên FAP, cả dòng tiêu đề, rồi dán vào đây`}
            placeholder={EXAM_PLACEHOLDER}
            value={text}
            onChange={read}
            foot={
              <span>
                {!text.trim()
                  ? 'Môn lấy từ cột “Môn thi”. Ô phòng trống hoặc “-” là chưa có phòng (lần thi sau chỉ có phòng khi phải thi lại).'
                  : rows.length
                    ? `Đọc được ${rows.length} buổi thi${meta && !meta.headerFound ? ' · không thấy dòng tiêu đề, đọc theo thứ tự cột của FAP' : ''}`
                    : 'Chưa đọc được dòng nào. Kiểm tra lại bảng đã copy.'}
              </span>
            }
          />
          {meta?.problems.map((p) => (
            <p key={p} className="tta-note is-error" role="alert">
              {p}
            </p>
          ))}
          {rows.length > 0 && (
            <>
              <div className="tta-sum" aria-live="polite">
                <span className="tta-badge">{rows.length} dòng</span>
                {errors > 0 && <span className="tta-badge is-error">{errors} dòng lỗi</span>}
                {warnings > 0 && <span className="tta-badge is-warn">{warnings} cảnh báo</span>}
                <span className="tta-badge is-new">{checked.filter((c) => c.status === 'new').length} mới</span>
              </div>
              <div className="tta-table-wrap">
                <table className="tta-table">
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Môn</th>
                      <th scope="col">Ngày</th>
                      <th scope="col">Giờ</th>
                      <th scope="col">Phòng</th>
                      <th scope="col">Hình thức</th>
                      <th scope="col">Loại</th>
                      <th scope="col">Công bố điểm</th>
                      <th scope="col">Trạng thái</th>
                      <th scope="col">
                        <span className="sr-only">Bỏ dòng</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {checked.map(({ r, issues, status, dup }, i) => (
                      <tr key={r.uid} className={cn(issues.some((x) => x.level === 'error') && 'is-error', dup && 'is-dup')}>
                        <td className="tta-num">{i + 1}</td>
                        <td>
                          <Picker className={cn('select select-sm', !r.subjectId && 'is-invalid')} value={r.subjectId ?? ''} aria-label={`Môn dòng ${i + 1}`} onChange={(e) => patch(r.uid, { subjectId: e.target.value || null })}>
                            <option value="">Chọn môn…</option>
                            {cls.subjects.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.code}
                              </option>
                            ))}
                          </Picker>
                          {r.subjectCode && !r.subjectId && <small className="tta-sub">Bảng ghi {r.subjectCode}</small>}
                        </td>
                        <td>
                          <input className="input input-sm" type="date" value={r.date ?? ''} aria-label={`Ngày thi dòng ${i + 1}`} onChange={(e) => patch(r.uid, { date: e.target.value || null })} />
                          {r.date && <small className="tta-sub">{WEEKDAY_LONG[weekdayIndex(r.date)]}</small>}
                        </td>
                        <td>
                          <TimeCell start={r.start} end={r.end} slots={{ ...detail.settings, slots: [] }} label={`Giờ thi dòng ${i + 1}`} onChange={(t) => patch(r.uid, { start: t?.start ?? null, end: t?.end ?? null })} />
                        </td>
                        <td>
                          <RoomCell value={r.room} settings={detail.settings} label={`Phòng thi dòng ${i + 1}`} onChange={(v) => patch(r.uid, { room: v })} />
                        </td>
                        <td>
                          <input className="input input-sm" value={r.form ?? ''} aria-label={`Hình thức thi dòng ${i + 1}`} onChange={(e) => patch(r.uid, { form: e.target.value || null })} />
                          {r.form && <small className="tta-sub">{examFormLabel(r.form)}</small>}
                        </td>
                        <td>
                          <input className="input input-sm tta-code" value={r.examType ?? ''} aria-label={`Loại thi dòng ${i + 1}`} onChange={(e) => patch(r.uid, { examType: e.target.value.replace(/\s+/g, '').toUpperCase() || null })} />
                          {r.examType && <small className="tta-sub">{examTypeLabel(r.examType)}</small>}
                        </td>
                        <td>
                          <input className="input input-sm" type="date" value={r.gradeDate ?? ''} aria-label={`Ngày công bố điểm dòng ${i + 1}`} onChange={(e) => patch(r.uid, { gradeDate: e.target.value || null })} />
                        </td>
                        <td>
                          <span className={cn('tta-status', `is-${status}`)}>{STATUS_TEXT[status]}</span>
                          <IssueList issues={issues} />
                        </td>
                        <td>
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Bỏ dòng ${i + 1}`} onClick={() => setRows((l) => l.filter((x) => x.uid !== r.uid))}>
                            <X className="ic ic-sm" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ModePick mode={mode} onChange={setMode} what={`các môn trong bảng (${target.label})`} />
              <div className="tta-foot">
                <span>{errors ? `Sửa hoặc bỏ ${errors} dòng lỗi trước khi lưu.` : 'Dán lại cùng một bảng sẽ không tạo buổi thi trùng.'}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => (read(''), setPasting(false))}>
                  Huỷ
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={!!errors || save.isPending} onClick={submit}>
                  {save.isPending ? 'Đang lưu…' : `Lưu ${rows.length} buổi thi`}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <ExamList detail={detail} readOnly={readOnly} adding={adding} onAdded={() => setAdding(false)} />
    </div>
  );
}

const dedupeIssues = (l: PasteIssue[]) => l.filter((x, i) => l.findIndex((y) => y.message === x.message) === i);

function ExamList({ detail, readOnly, adding, onAdded }: { detail: TimetableClassDetailDto; readOnly: boolean; adding: boolean; onAdded: () => void }) {
  const target = useExamTarget(detail);
  const [editing, setEditing] = useState<string | null>(null);
  const del = useDeleteExam();
  const undoToast = useUndoToast();
  const toast = useToast();
  const bySubject = useMemo(() => {
    const m = new Map<string, ExamSessionDto[]>();
    for (const s of detail.exams) m.set(s.subject.code, [...(m.get(s.subject.code) ?? []), s]);
    return [...m.entries()];
  }, [detail.exams]);
  if (!detail.exams.length && !adding)
    return (
      <div className="tta-empty">
        <CalendarPlus className="ic" aria-hidden />
        <p>
          <b>Chưa có lịch thi ({target.label}).</b>
          {readOnly ? 'Kỳ này chỉ xem được.' : 'Dán bảng lịch thi từ FAP; môn được nhận theo cột “Môn thi”.'}
        </p>
      </div>
    );
  return (
    <div className="tta-list">
      {adding && <ExamEditor detail={detail} onDone={onAdded} />}
      {bySubject.map(([code, list]) => (
        <section key={code} className="tta-group" aria-label={`Lịch thi ${code}`}>
          <h5>
            <span className="tta-code">{code}</span> <small>{list.length} buổi thi</small>
          </h5>
          <ul>
            {list.map((s) =>
              editing === s.id ? (
                <li key={s.id}>
                  <ExamEditor detail={detail} exam={s} onDone={() => setEditing(null)} />
                </li>
              ) : (
                <li key={s.id} className="tta-item">
                  <span className="tta-when">
                    <b>{fmtDate(s.date)}</b>
                    <small>{WEEKDAY_LONG[weekdayIndex(s.date)]}</small>
                  </span>
                  <span className="tta-time-chip">{fmtRange(s.start, s.end)}</span>
                  {s.classCode === '*' && !s.room ? <span className="tta-room is-none">Theo danh sách</span> : <RoomText room={s.room} settings={detail.settings} />}
                  <span className="tta-lect" title={`${s.form} · ${s.examType}`}>
                    {examFormLabel(s.form)} · <b>{s.examType || '—'}</b>
                  </span>
                  <span className="tta-extra">{s.gradeDate && <span className="tta-chip">Công bố điểm {fmtDate(s.gradeDate)}</span>}</span>
                  {!readOnly && (
                    <span className="tta-acts">
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Sửa buổi thi ${code} ${fmtDate(s.date)}`} onClick={() => setEditing(s.id)}>
                        <Pencil className="ic ic-sm" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        aria-label={`Xoá buổi thi ${code} ${fmtDate(s.date)}`}
                        onClick={() => del.mutate(s.id, { onSuccess: (r) => undoToast('Đã xoá buổi thi', r, `${code} · ${fmtDate(s.date)}`), onError: (e) => toast.error('Chưa xoá được', toApiError(e).message) })}
                      >
                        <Trash2 className="ic ic-sm" />
                      </button>
                    </span>
                  )}
                </li>
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function ExamEditor({ detail, exam, onDone }: { detail: TimetableClassDetailDto; exam?: ExamSessionDto; onDone: () => void }) {
  const save = useSaveExamTo(useExamTarget(detail).url);
  const toast = useToast();
  const [d, setD] = useState({
    subjectId: exam?.subject.id ?? detail.class.subjects[0]?.id ?? '',
    date: exam?.date ?? '',
    time: exam ? fmtRange(exam.start, exam.end) : '',
    room: exam?.room ?? '',
    form: exam?.form ?? '',
    examType: exam?.examType ?? '',
    gradeDate: exam?.gradeDate ?? '',
    attendanceNote: exam?.attendanceNote ?? '',
    note: exam?.note ?? '',
  });
  const t = parseTimeRange(d.time, []);
  const problem = d.date ? dateTermProblem(d.date, detail.class.termCode, detail.terms) : null;
  const ok = Boolean(d.subjectId && d.date && t) && !problem;
  const f = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) });
  const submit = () =>
    t &&
    save.mutate(
      {
        id: exam?.id,
        subjectId: d.subjectId,
        input: { date: d.date, start: t.start, end: t.end, room: d.room || null, form: d.form, examType: d.examType, gradeDate: d.gradeDate || null, attendanceNote: d.attendanceNote || null, note: d.note || null },
      },
      { onSuccess: () => (toast.success(exam ? 'Đã lưu buổi thi' : 'Đã thêm buổi thi'), onDone()), onError: (e) => toast.error('Chưa lưu được', toApiError(e).message) },
    );
  return (
    <form
      className="tta-edit"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) submit();
      }}
    >
      {!exam && (
        <label className="is-wide">
          <span>Môn</span>
          <Picker className="select select-sm" required {...f('subjectId')}>
            {detail.class.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {subjectLabel(s)}
              </option>
            ))}
          </Picker>
        </label>
      )}
      <label>
        <span>Ngày thi</span>
        <input className="input input-sm" type="date" required {...f('date')} />
      </label>
      <label>
        <span>Giờ</span>
        <input className={cn('input input-sm', d.time && !t && 'is-invalid')} placeholder="12h50-15h00" required {...f('time')} />
      </label>
      <label>
        <span>Phòng</span>
        <input className="input input-sm" placeholder="Để trống nếu chưa có" {...f('room')} />
      </label>
      <label>
        <span>Hình thức thi</span>
        <input className="input input-sm" placeholder="Practical_Exam" {...f('form')} />
      </label>
      <label>
        <span>Loại thi</span>
        <input className="input input-sm" placeholder="FE, 2NDFE" {...f('examType')} />
      </label>
      <label>
        <span>Ngày công bố điểm</span>
        <input className="input input-sm" type="date" {...f('gradeDate')} />
      </label>
      <label className="is-wide">
        <span>Ghi chú điểm danh</span>
        <input className="input input-sm" {...f('attendanceNote')} />
      </label>
      <label className="is-wide">
        <span>Ghi chú</span>
        <input className="input input-sm" {...f('note')} />
      </label>
      {problem && (
        <p className="tta-note is-error is-wide" role="alert">
          {problem}
        </p>
      )}
      <div className="tta-edit-foot is-wide">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
          Huỷ
        </button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={!ok || save.isPending}>
          <Check className="ic ic-sm" />
          {exam ? 'Lưu buổi thi' : 'Thêm buổi thi'}
        </button>
      </div>
    </form>
  );
}
