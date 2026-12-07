import { useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CalendarPlus, Check, ClipboardPaste, Link2, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  WEEKDAY_LONG,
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
  termForDate,
  termProblem,
  weekdayIndex,
  type ClassSessionDto,
  type ExamDraft,
  type ExamSessionDto,
  type ImportMode,
  type PasteIssue,
  type SessionDraft,
  type TermRange,
  type TimetableAdminDto,
  type TimetableImportResult,
  type TimetableSettings,
} from '@kaned/shared';
import { cn } from '@/lib/cn';
import { toApiError } from '@/lib/api';
import { useToast } from '@/providers/ToastProvider';
import { useDeleteExam, useDeleteSession, useImportExams, useImportSessions, useSaveExam, useSaveLecturerLink, useSaveSession, useTimetableAdmin, useUndoImport } from './api';

/**
 * The subject's timetable for admins: paste the class-session table from FLM and the exam table from FAP,
 * check the preview, save; then edit or delete any row by hand. Saving can be undone from the toast.
 */
export function TimetableAdmin({ subjectId, universityId, subjectCode }: { subjectId: string; universityId: string; subjectCode: string }) {
  const { data, isLoading, isError, refetch } = useTimetableAdmin(subjectId);
  const [tab, setTab] = useState<'sessions' | 'exams'>('sessions');
  if (isLoading) return <div className="tta-skel" aria-busy="true" aria-label="Đang tải thời khoá biểu" />;
  if (isError || !data)
    return (
      <p className="tta-note is-error" role="alert">
        Chưa tải được thời khoá biểu của môn.{' '}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refetch()}>
          Thử lại
        </button>
      </p>
    );
  return (
    <div className="tta">
      <div className="seg" role="tablist" aria-label="Loại lịch">
        <button type="button" role="tab" aria-selected={tab === 'sessions'} aria-pressed={tab === 'sessions'} onClick={() => setTab('sessions')}>
          Lịch học <span className="tta-n">{data.sessions.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'exams'} aria-pressed={tab === 'exams'} onClick={() => setTab('exams')}>
          Lịch thi <span className="tta-n">{data.exams.length}</span>
        </button>
      </div>
      {tab === 'sessions' ? <SessionsPane data={data} subjectId={subjectId} universityId={universityId} /> : <ExamsPane data={data} subjectId={subjectId} subjectCode={subjectCode} />}
    </div>
  );
}

/* ─────────────────────────────── shared bits ─────────────────────────────── */

const minToText = (s: number | null, e: number | null) => (s !== null && e !== null ? fmtRange(s, e) : '');
type RowStatus = 'new' | 'update' | 'same';
const STATUS_TEXT: Record<RowStatus, string> = { new: 'Mới', update: 'Cập nhật', same: 'Đã có, không đổi' };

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

function useUndoToast(subjectId: string) {
  const toast = useToast();
  const undo = useUndoImport(subjectId);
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
      <textarea id={id} className="textarea" rows={5} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} />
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

const termIssue = (date: string | null, today: string, terms: TermRange[]): PasteIssue[] => {
  if (!date) return [];
  const p = termProblem(date, today, terms);
  return p ? [{ level: 'error', field: 'date', message: p }] : [];
};

/* ─────────────────────────────── class sessions ─────────────────────────────── */

type SessionRowDraft = SessionDraft & { uid: string; link?: string | null };

const SESSION_PLACEHOLDER = '#\tNgày học\tSlot học\tPhòng\tGiảng viên\tLớp học\tTrạng thái\tGhi chú\n1\tThứ Ba 23/02/2027\t09:30 - 11:45\tA506\tKieuNTT10\tSE1903\tChưa điểm danh\t-';

function validateSession(r: SessionRowDraft): PasteIssue[] {
  const out: PasteIssue[] = [];
  if (!r.date) out.push({ level: 'error', field: 'date', message: 'Thiếu ngày học.' });
  if (r.start === null || r.end === null) out.push({ level: 'error', field: 'time', message: 'Giờ học chưa đúng, ví dụ 09:30 - 11:45.' });
  if (!r.classCode) out.push({ level: 'error', field: 'class', message: 'Thiếu lớp học.' });
  return out;
}

function SessionsPane({ data, subjectId, universityId }: { data: TimetableAdminDto; subjectId: string; universityId: string }) {
  const toast = useToast();
  const undoToast = useUndoToast(subjectId);
  const save = useImportSessions(subjectId);
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [rows, setRows] = useState<SessionRowDraft[]>([]);
  const [parsedMeta, setParsedMeta] = useState<{ ignored: string[]; problems: string[]; headerFound: boolean } | null>(null);
  const [mode, setMode] = useState<ImportMode>('merge');
  const [adding, setAdding] = useState(false);

  const read = (t: string) => {
    setText(t);
    const r = parseSessionsPaste(t, data.settings.slots);
    setRows(r.rows.map((x, i) => ({ ...x, uid: `${i}-${x.row}` })));
    setParsedMeta(t.trim() ? { ignored: r.ignored, problems: r.problems, headerFound: r.headerFound } : null);
  };

  const existing = useMemo(() => new Map(data.sessions.map((s) => [sessionKey({ classCode: s.classCode, date: s.date, start: s.start }), s])), [data.sessions]);
  const checked = useMemo(() => {
    const seen = new Map<string, number>();
    for (const r of rows) seen.set(sessionKey(r), (seen.get(sessionKey(r)) ?? 0) + 1);
    return rows.map((r) => {
      const issues = [...r.issues.filter((i) => i.level === 'warning'), ...validateSession(r), ...termIssue(r.date, data.today, data.terms)];
      const key = sessionKey(r);
      if ((seen.get(key) ?? 0) > 1) issues.push({ level: 'warning', message: 'Trùng ngày, giờ và lớp với một dòng khác trong bảng; chỉ dòng cuối được lưu.' });
      const old = existing.get(key);
      const status: RowStatus = !old ? 'new' : old.end === r.end && old.room === r.room && (old.lecturer?.code ?? null) === r.lecturerCode && old.note === r.note ? 'same' : 'update';
      return { r, issues, status, dup: (seen.get(key) ?? 0) > 1 };
    });
  }, [rows, existing, data.today, data.terms]);
  const errors = checked.filter((c) => c.issues.some((i) => i.level === 'error')).length;
  const warnings = checked.filter((c) => c.issues.some((i) => i.level === 'warning')).length;
  const lecturerCodes = [...new Set(rows.map((r) => r.lecturerCode).filter(Boolean) as string[])];

  const patch = (uid: string, p: Partial<SessionRowDraft>) => setRows((l) => l.map((r) => (r.uid === uid ? { ...r, ...p, issues: r.issues.filter((i) => !p || !Object.keys(p).some((k) => i.field === k || (k === 'start' && i.field === 'time'))) } : r)));

  const submit = () =>
    save.mutate(
      {
        subjectId,
        mode,
        rows: rows.map((r) => ({ date: r.date!, start: r.start!, end: r.end!, room: r.room, lecturerCode: r.lecturerCode, classCode: r.classCode!, note: r.note })),
      },
      {
        onSuccess: (res) => {
          undoToast('Đã lưu lịch học', res, summary(res));
          setText('');
          setRows([]);
          setParsedMeta(null);
          setPasting(false);
        },
        onError: (e) => toast.error('Chưa lưu được lịch học', toApiError(e).message),
      },
    );

  return (
    <div className="tta-pane">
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

      {pasting && (
        <div className="tta-import">
          <PasteBox
            id={`tt-sessions-${subjectId}`}
            label="Copy bảng điểm danh của lớp trên FLM (cả dòng tiêu đề) rồi dán vào đây"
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
                      <th scope="col">Lớp</th>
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
                          {r.date && <small className="tta-sub">{WEEKDAY_LONG[weekdayIndex(r.date)]} · {termForDate(r.date, data.terms)}</small>}
                        </td>
                        <td>
                          <TimeCell start={r.start} end={r.end} slots={data.settings} label={`Giờ học dòng ${i + 1}`} onChange={(t) => patch(r.uid, { start: t?.start ?? null, end: t?.end ?? null })} />
                        </td>
                        <td>
                          <RoomCell value={r.room} settings={data.settings} label={`Phòng dòng ${i + 1}`} onChange={(v) => patch(r.uid, { room: v })} />
                        </td>
                        <td>
                          <input className="input input-sm" value={r.lecturerCode ?? ''} aria-label={`Giảng viên dòng ${i + 1}`} onChange={(e) => patch(r.uid, { lecturerCode: e.target.value.trim() || null })} />
                        </td>
                        <td>
                          <input className="input input-sm tta-code" value={r.classCode ?? ''} aria-label={`Lớp dòng ${i + 1}`} onChange={(e) => patch(r.uid, { classCode: e.target.value.replace(/\s+/g, '').toUpperCase() || null })} />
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
              {lecturerCodes.length > 0 && <LecturerLinks codes={lecturerCodes} data={data} subjectId={subjectId} universityId={universityId} />}
              <ModePick mode={mode} onChange={setMode} what="các lớp trong bảng" />
              <div className="tta-foot">
                <span>{errors ? `Sửa hoặc bỏ ${errors} dòng lỗi trước khi lưu.` : 'Dán lại cùng một bảng sẽ không tạo buổi trùng.'}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => read('')}>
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

      <SessionList data={data} subjectId={subjectId} adding={adding} onAdded={() => setAdding(false)} />
    </div>
  );
}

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
      {start !== null && end !== null && <small className="tta-sub">{slot ? `Slot ${slot}` : 'Ngoài slot'}</small>}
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

function LecturerLinks({ codes, data, subjectId, universityId }: { codes: string[]; data: TimetableAdminDto; subjectId: string; universityId: string }) {
  const save = useSaveLecturerLink(subjectId, universityId);
  const toast = useToast();
  const known = new Map(data.lecturerLinks.map((l) => [l.code.toLowerCase(), l]));
  return (
    <div className="tta-links">
      <h5>
        <Link2 className="ic ic-xs" />
        Link vào học theo giảng viên
      </h5>
      <p className="se-hint">Mỗi giảng viên thường dạy qua một link (Meet, Teams, Zoom). Các buổi của họ dùng link này, trừ buổi có link riêng.</p>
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

function SessionList({ data, subjectId, adding, onAdded }: { data: TimetableAdminDto; subjectId: string; adding: boolean; onAdded: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const del = useDeleteSession(subjectId);
  const undoToast = useUndoToast(subjectId);
  const toast = useToast();
  const byClass = useMemo(() => {
    const m = new Map<string, ClassSessionDto[]>();
    for (const s of data.sessions) m.set(s.classCode, [...(m.get(s.classCode) ?? []), s]);
    return [...m.entries()];
  }, [data.sessions]);
  if (!data.sessions.length && !adding)
    return (
      <div className="tta-empty">
        <CalendarPlus className="ic" aria-hidden />
        <p>
          <b>Môn này chưa có lịch học.</b>
          Dán bảng điểm danh của lớp từ FLM để tạo nhanh, hoặc thêm từng buổi.
        </p>
      </div>
    );
  return (
    <div className="tta-list">
      {adding && <SessionEditor data={data} subjectId={subjectId} onDone={onAdded} />}
      {byClass.map(([cls, list]) => (
        <section key={cls} className="tta-group" aria-label={`Lớp ${cls}`}>
          <h5>
            <span className="tta-code">{cls}</span> <small>{list.length} buổi</small>
          </h5>
          <ul>
            {list.map((s) =>
              editing === s.id ? (
                <li key={s.id}>
                  <SessionEditor data={data} subjectId={subjectId} session={s} onDone={() => setEditing(null)} />
                </li>
              ) : (
                <li key={s.id} className="tta-item">
                  <span className="tta-when">
                    <b>{fmtDate(s.date)}</b>
                    <small>{WEEKDAY_LONG[weekdayIndex(s.date)]}</small>
                  </span>
                  <span className="tta-time-chip">
                    {fmtRange(s.start, s.end)}
                    <small>{slotFor(s.start, s.end, data.settings.slots) ? `Slot ${slotFor(s.start, s.end, data.settings.slots)}` : 'Ngoài slot'}</small>
                  </span>
                  <RoomText room={s.room} settings={data.settings} />
                  <span className="tta-lect">{s.lecturer ? (s.lecturer.name ? `${s.lecturer.code} · ${s.lecturer.name}` : s.lecturer.code) : '—'}</span>
                  <span className="tta-extra">
                    {s.linkOverride && (
                      <span className="tta-chip" title={s.linkOverride}>
                        <Link2 className="ic ic-xs" /> Link riêng
                      </span>
                    )}
                    {s.note && <span className="tta-note-text">{s.note}</span>}
                  </span>
                  <span className="tta-acts">
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Sửa buổi ${fmtDate(s.date)}`} onClick={() => setEditing(s.id)}>
                      <Pencil className="ic ic-sm" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      aria-label={`Xoá buổi ${fmtDate(s.date)}`}
                      onClick={() => del.mutate(s.id, { onSuccess: (r) => undoToast('Đã xoá buổi học', r, `${s.classCode} · ${fmtDate(s.date)}`), onError: (e) => toast.error('Chưa xoá được', toApiError(e).message) })}
                    >
                      <Trash2 className="ic ic-sm" />
                    </button>
                  </span>
                </li>
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}

function RoomText({ room, settings }: { room: string | null; settings: TimetableSettings }) {
  const r = parseRoom(room, settings);
  if (!r) return <span className="tta-room is-none">Chưa có phòng</span>;
  return (
    <span className={cn('tta-room', r.online && 'is-online')} title={roomLongLabel(r)}>
      {r.online ? 'Online' : r.code}
      <span className="sr-only"> ({roomLongLabel(r)})</span>
    </span>
  );
}

function SessionEditor({ data, subjectId, session, onDone }: { data: TimetableAdminDto; subjectId: string; session?: ClassSessionDto; onDone: () => void }) {
  const save = useSaveSession(subjectId);
  const toast = useToast();
  const [d, setD] = useState({
    date: session?.date ?? '',
    time: session ? fmtRange(session.start, session.end) : '',
    room: session?.room ?? '',
    lecturerCode: session?.lecturer?.code ?? '',
    classCode: session?.classCode ?? data.sessions[0]?.classCode ?? '',
    note: session?.note ?? '',
    link: session?.linkOverride ?? '',
  });
  const t = parseTimeRange(d.time, data.settings.slots);
  const problem = d.date ? termProblem(d.date, data.today, data.terms) : null;
  const ok = Boolean(d.date && t && d.classCode.trim()) && !problem;
  const submit = () =>
    t &&
    save.mutate(
      { id: session?.id, input: { date: d.date, start: t.start, end: t.end, room: d.room || null, lecturerCode: d.lecturerCode || null, classCode: d.classCode, note: d.note || null, link: d.link || null } },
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
      <label>
        <span>Lớp</span>
        <input className="input input-sm" required {...f('classCode')} />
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

type ExamRowDraft = ExamDraft & { uid: string };

const EXAM_PLACEHOLDER = 'Ngày\tThời gian\tPhòng\tMôn thi\tHình thức thi\tLoại thi\tNgày công bố điểm\tGhi chú điểm danh\tGhi chú\n06/12/2026\t12h50-15h00\tG204\tPMG201c - Quản trị dự án\tPractical_Exam\tFE\t11/12/2026';

function ExamsPane({ data, subjectId, subjectCode }: { data: TimetableAdminDto; subjectId: string; subjectCode: string }) {
  const toast = useToast();
  const undoToast = useUndoToast(subjectId);
  const save = useImportExams(subjectId);
  const knownClasses = useMemo(() => [...new Set([...data.sessions, ...data.exams].map((s) => s.classCode))].sort(), [data.sessions, data.exams]);
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [rows, setRows] = useState<ExamRowDraft[]>([]);
  const [meta, setMeta] = useState<{ problems: string[]; headerFound: boolean } | null>(null);
  const [classCode, setClassCode] = useState(knownClasses[0] ?? '');
  const [mode, setMode] = useState<ImportMode>('merge');
  const [adding, setAdding] = useState(false);

  const read = (t: string) => {
    setText(t);
    const r = parseExamsPaste(t);
    setRows(r.rows.map((x, i) => ({ ...x, uid: `${i}-${x.row}` })));
    setMeta(t.trim() ? { problems: r.problems, headerFound: r.headerFound } : null);
  };
  const cls = classCode.replace(/\s+/g, '').toUpperCase();
  const existing = useMemo(() => new Map(data.exams.filter((e) => e.classCode === cls).map((e) => [examKey({ date: e.date, start: e.start, form: e.form, examType: e.examType }), e])), [data.exams, cls]);
  const checked = useMemo(() => {
    const seen = new Map<string, number>();
    for (const r of rows) seen.set(examKey(r), (seen.get(examKey(r)) ?? 0) + 1);
    return rows.map((r) => {
      const issues: PasteIssue[] = [...r.issues, ...termIssue(r.date, data.today, data.terms)];
      if (!r.date) issues.push({ level: 'error', field: 'date', message: 'Thiếu ngày thi.' });
      if (r.start === null || r.end === null) issues.push({ level: 'error', field: 'time', message: 'Giờ thi chưa đúng, ví dụ 12h50-15h00.' });
      if (r.subjectCode && r.subjectCode.toLowerCase() !== subjectCode.toLowerCase()) issues.push({ level: 'warning', message: `Môn thi ${r.subjectCode} khác môn đang sửa (${subjectCode}).` });
      const key = examKey(r);
      if ((seen.get(key) ?? 0) > 1) issues.push({ level: 'warning', message: 'Trùng một dòng khác trong bảng; chỉ dòng cuối được lưu.' });
      const old = existing.get(key);
      const status: RowStatus = !old ? 'new' : old.end === r.end && old.room === r.room && old.gradeDate === r.gradeDate && old.note === r.note && old.attendanceNote === r.attendanceNote ? 'same' : 'update';
      return { r, issues: dedupeIssues(issues), status, dup: (seen.get(key) ?? 0) > 1 };
    });
  }, [rows, existing, data.today, data.terms, subjectCode]);
  const errors = checked.filter((c) => c.issues.some((i) => i.level === 'error')).length;
  const warnings = checked.filter((c) => c.issues.some((i) => i.level === 'warning')).length;
  const patch = (uid: string, p: Partial<ExamRowDraft>) => setRows((l) => l.map((r) => (r.uid === uid ? { ...r, ...p, issues: r.issues.filter((i) => !Object.keys(p).some((k) => i.field === k || (k === 'start' && i.field === 'time'))) } : r)));

  const submit = () =>
    save.mutate(
      {
        subjectId,
        classCode: cls,
        mode,
        rows: rows.map((r) => ({ date: r.date!, start: r.start!, end: r.end!, room: r.room, form: r.form ?? '', examType: r.examType ?? '', gradeDate: r.gradeDate, attendanceNote: r.attendanceNote, note: r.note })),
      },
      {
        onSuccess: (res) => {
          undoToast(`Đã lưu lịch thi lớp ${cls}`, res, summary(res));
          read('');
          setPasting(false);
        },
        onError: (e) => toast.error('Chưa lưu được lịch thi', toApiError(e).message),
      },
    );

  return (
    <div className="tta-pane">
      <div className="ase-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPasting((p) => !p)} aria-expanded={pasting}>
          <ClipboardPaste className="ic ic-sm" />
          Dán bảng từ FAP
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding(true)} disabled={adding}>
          <Plus className="ic ic-sm" />
          Thêm buổi thi
        </button>
      </div>

      {pasting && (
        <div className="tta-import">
          <label className="tta-class-pick">
            <span className="label">Lịch thi của lớp</span>
            <input className="input input-sm tta-code" list={`tt-classes-${subjectId}`} value={classCode} placeholder="SE1903" onChange={(e) => setClassCode(e.target.value)} aria-describedby={`tt-class-hint-${subjectId}`} />
            <datalist id={`tt-classes-${subjectId}`}>
              {knownClasses.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <small id={`tt-class-hint-${subjectId}`} className="se-hint">
              Bảng thi của FAP không có cột lớp; lịch dán vào được áp cho cả lớp này.
            </small>
          </label>
          <PasteBox
            id={`tt-exams-${subjectId}`}
            label="Copy bảng lịch thi trên FAP (cả dòng tiêu đề) rồi dán vào đây"
            placeholder={EXAM_PLACEHOLDER}
            value={text}
            onChange={read}
            foot={
              <span>
                {!text.trim()
                  ? 'Ô phòng trống hoặc “-” là chưa có phòng (lần thi sau chỉ có phòng khi phải thi lại).'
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
                      <th scope="col">Ngày</th>
                      <th scope="col">Giờ</th>
                      <th scope="col">Phòng</th>
                      <th scope="col">Hình thức</th>
                      <th scope="col">Loại</th>
                      <th scope="col">Công bố điểm</th>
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
                          <input className="input input-sm" type="date" value={r.date ?? ''} aria-label={`Ngày thi dòng ${i + 1}`} onChange={(e) => patch(r.uid, { date: e.target.value || null })} />
                          {r.date && <small className="tta-sub">{WEEKDAY_LONG[weekdayIndex(r.date)]}</small>}
                        </td>
                        <td>
                          <TimeCell start={r.start} end={r.end} slots={{ ...data.settings, slots: [] }} label={`Giờ thi dòng ${i + 1}`} onChange={(t) => patch(r.uid, { start: t?.start ?? null, end: t?.end ?? null })} />
                        </td>
                        <td>
                          <RoomCell value={r.room} settings={data.settings} label={`Phòng thi dòng ${i + 1}`} onChange={(v) => patch(r.uid, { room: v })} />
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
              <ModePick mode={mode} onChange={setMode} what={`lớp ${cls || '…'}`} />
              <div className="tta-foot">
                <span>{!cls ? 'Chọn lớp cho lịch thi.' : errors ? `Sửa hoặc bỏ ${errors} dòng lỗi trước khi lưu.` : 'Dán lại cùng một bảng sẽ không tạo buổi thi trùng.'}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => read('')}>
                  Huỷ
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={!!errors || !cls || save.isPending} onClick={submit}>
                  {save.isPending ? 'Đang lưu…' : `Lưu ${rows.length} buổi thi`}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <ExamList data={data} subjectId={subjectId} adding={adding} onAdded={() => setAdding(false)} knownClasses={knownClasses} />
    </div>
  );
}

const dedupeIssues = (l: PasteIssue[]) => l.filter((x, i) => l.findIndex((y) => y.message === x.message) === i);

function ExamList({ data, subjectId, adding, onAdded, knownClasses }: { data: TimetableAdminDto; subjectId: string; adding: boolean; onAdded: () => void; knownClasses: string[] }) {
  const [editing, setEditing] = useState<string | null>(null);
  const del = useDeleteExam(subjectId);
  const undoToast = useUndoToast(subjectId);
  const toast = useToast();
  const byClass = useMemo(() => {
    const m = new Map<string, ExamSessionDto[]>();
    for (const s of data.exams) m.set(s.classCode, [...(m.get(s.classCode) ?? []), s]);
    return [...m.entries()];
  }, [data.exams]);
  if (!data.exams.length && !adding)
    return (
      <div className="tta-empty">
        <CalendarPlus className="ic" aria-hidden />
        <p>
          <b>Môn này chưa có lịch thi.</b>
          Dán bảng lịch thi từ FAP, chọn lớp, rồi lưu.
        </p>
      </div>
    );
  return (
    <div className="tta-list">
      {adding && <ExamEditor data={data} subjectId={subjectId} knownClasses={knownClasses} onDone={onAdded} />}
      {byClass.map(([cls, list]) => (
        <section key={cls} className="tta-group" aria-label={`Lịch thi lớp ${cls}`}>
          <h5>
            <span className="tta-code">{cls}</span> <small>{list.length} buổi thi</small>
          </h5>
          <ul>
            {list.map((s) =>
              editing === s.id ? (
                <li key={s.id}>
                  <ExamEditor data={data} subjectId={subjectId} exam={s} knownClasses={knownClasses} onDone={() => setEditing(null)} />
                </li>
              ) : (
                <li key={s.id} className="tta-item">
                  <span className="tta-when">
                    <b>{fmtDate(s.date)}</b>
                    <small>{WEEKDAY_LONG[weekdayIndex(s.date)]}</small>
                  </span>
                  <span className="tta-time-chip">{fmtRange(s.start, s.end)}</span>
                  <RoomText room={s.room} settings={data.settings} />
                  <span className="tta-lect" title={`${s.form} · ${s.examType}`}>
                    {examFormLabel(s.form)} · <b>{s.examType || '—'}</b>
                  </span>
                  <span className="tta-extra">{s.gradeDate && <span className="tta-chip">Công bố điểm {fmtDate(s.gradeDate)}</span>}</span>
                  <span className="tta-acts">
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Sửa buổi thi ${fmtDate(s.date)}`} onClick={() => setEditing(s.id)}>
                      <Pencil className="ic ic-sm" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      aria-label={`Xoá buổi thi ${fmtDate(s.date)}`}
                      onClick={() => del.mutate(s.id, { onSuccess: (r) => undoToast('Đã xoá buổi thi', r, `${s.classCode} · ${fmtDate(s.date)}`), onError: (e) => toast.error('Chưa xoá được', toApiError(e).message) })}
                    >
                      <Trash2 className="ic ic-sm" />
                    </button>
                  </span>
                </li>
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}

function ExamEditor({ data, subjectId, exam, knownClasses, onDone }: { data: TimetableAdminDto; subjectId: string; exam?: ExamSessionDto; knownClasses: string[]; onDone: () => void }) {
  const save = useSaveExam(subjectId);
  const toast = useToast();
  const [d, setD] = useState({
    classCode: exam?.classCode ?? knownClasses[0] ?? '',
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
  const problem = d.date ? termProblem(d.date, data.today, data.terms) : null;
  const ok = Boolean(d.date && t && (exam || d.classCode.trim())) && !problem;
  const f = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) });
  const submit = () =>
    t &&
    save.mutate(
      {
        id: exam?.id,
        classCode: d.classCode,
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
        <label>
          <span>Lớp</span>
          <input className="input input-sm" required {...f('classCode')} />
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

