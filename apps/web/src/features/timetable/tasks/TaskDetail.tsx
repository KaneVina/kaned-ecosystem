import { useState, type FormEvent } from 'react';
import { AlertTriangle, AlignLeft, CalendarClock, Check, CircleDot, ClipboardList, ExternalLink, Flag, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { TASK_STATUSES, TASK_STATUS_LABELS, WEEKDAY_LONG, WEEKDAY_SHORT, canManageGroup, fmtDate, isOverdue, vnNow, weekdayIndex, type TaskDetailDto, type TaskDto, type TaskStatus } from '@kaned/shared';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/cn';
import { toApiError } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { useAddWork, useDeleteWork, useSetAssignees, useTaskDetail, useTaskGroups, useToggleWork, useUpdateTask } from './api';
import { Picker } from '@/components/ui/Picker';

/** "Thứ 5, 10/12/2026, 13:00" in Vietnam time. */
export function fmtWhen(iso: string | null) {
  if (!iso) return null;
  const n = vnNow(Date.parse(iso));
  return `${WEEKDAY_LONG[weekdayIndex(n.date)]}, ${fmtDate(n.date)}, ${String(Math.floor(n.min / 60)).padStart(2, '0')}:${String(n.min % 60).padStart(2, '0')}`;
}

/** "T5 10/12, 13:00", for tables. */
export function fmtWhenShort(iso: string | null) {
  if (!iso) return null;
  const n = vnNow(Date.parse(iso));
  const [, m, d] = n.date.split('-');
  return `${WEEKDAY_SHORT[weekdayIndex(n.date)]} ${d}/${m}, ${String(Math.floor(n.min / 60)).padStart(2, '0')}:${String(n.min % 60).padStart(2, '0')}`;
}

/** "còn 2 ngày", "quá hạn 3 giờ". */
export function dueText(iso: string | null, now = Date.now()) {
  if (!iso) return null;
  const min = Math.round((Date.parse(iso) - now) / 60_000);
  const abs = Math.abs(min);
  const span = abs >= 1440 ? `${Math.floor(abs / 1440)} ngày` : abs >= 60 ? `${Math.floor(abs / 60)} giờ` : `${abs} phút`;
  return min >= 0 ? `còn ${span}` : `quá hạn ${span}`;
}

export function TaskStatusBadge({ task, hideStatus }: { task: Pick<TaskDto, 'status' | 'deadlineAt'>; hideStatus?: boolean }) {
  const over = isOverdue(task);
  return (
    <span className="tk-status-wrap">
      {!hideStatus && (
        <span className={cn('tk-status', `is-${task.status.toLowerCase()}`)}>
          <span className="tk-status-dot" aria-hidden />
          {TASK_STATUS_LABELS[task.status]}
        </span>
      )}
      {over && (
        <span className="tk-overdue">
          <AlertTriangle className="ic ic-xs" aria-hidden />
          Quá hạn
        </span>
      )}
    </span>
  );
}

export function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <span className="tk-progress" role="img" aria-label={`${label}: ${done} trên ${total} việc xong`}>
      <span className="tk-progress-bar">
        <span style={{ width: `${pct}%` }} />
      </span>
      <span className="tk-progress-n">{total ? `${done}/${total}` : '—'}</span>
    </span>
  );
}

/** The task on top, then who does what: people, their large tasks and the subtasks under them. */
export function TaskDetail({ id }: { id: string }) {
  const { data: t, isLoading, isError, refetch } = useTaskDetail(id);
  const { user } = useAuth();
  const update = useUpdateTask();
  const toast = useToast();
  if (isLoading) return <div className="tt-skel-card" style={{ height: 220 }} aria-busy="true" aria-label="Đang tải nhiệm vụ" />;
  if (isError || !t)
    return (
      <p className="tt-muted" role="alert">
        Chưa tải được nhiệm vụ.{' '}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refetch()}>
          Thử lại
        </button>
      </p>
    );
  const manage = canManageGroup(t.myRole);
  const assigned = t.assignees.some((a) => a.person.id === user?.id);
  // Whoever can change the status sees it once, in its own row; the others see the badge.
  const canPick = manage || assigned;
  // The tile shows the day it happens, or else the day it is due; a task with neither has no tile.
  const at = t.eventAt ?? t.deadlineAt;
  const day = at ? vnNow(Date.parse(at)).date : null;
  return (
    <article className="tt-detail is-task">
      <header className={cn('tt-detail-head', !day && 'is-plain')}>
        {day && (
          <span className="tt-detail-tile" aria-hidden>
            <small>{WEEKDAY_SHORT[weekdayIndex(day)]}</small>
            <b>{Number(day.slice(8))}</b>
            <small>Th{Number(day.slice(5, 7))}</small>
          </span>
        )}
        <div className="tt-detail-title">
          <span className="tt-detail-kind">
            <ClipboardList className="ic ic-sm" aria-hidden />
            {t.type.name}
          </span>
          <h2>{t.code}</h2>
          <p>{t.content}</p>
          {(!canPick || isOverdue(t)) && <TaskStatusBadge task={t} hideStatus={canPick} />}
        </div>
      </header>
      <dl className="tt-rows">
        {canPick && (
          <div className="tt-row tk-row-pick">
            <dt>
              <CircleDot className="ic ic-sm" aria-hidden />
              Trạng thái
            </dt>
            <dd>
              <label className="tk-status-pick">
                <span className="sr-only">Đổi trạng thái</span>
                <Picker
                  className="select select-sm"
                  value={t.status}
                  onChange={(e) =>
                    update.mutate({ id: t.id, input: { status: e.target.value as TaskStatus } }, { onError: (er) => toast.error('Chưa đổi được trạng thái', toApiError(er).message) })
                  }
                >
                  {TASK_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {TASK_STATUS_LABELS[s]}
                    </option>
                  ))}
                </Picker>
              </label>
            </dd>
          </div>
        )}
        <div className="tt-row">
          <dt>
            <Users className="ic ic-sm" aria-hidden />
            Nhóm
          </dt>
          <dd>{t.group.name}</dd>
        </div>
        <div className="tt-row">
          <dt>
            <CalendarClock className="ic ic-sm" aria-hidden />
            Thời gian
          </dt>
          <dd>{fmtWhen(t.eventAt) ?? <span className="tt-muted">Chưa đặt</span>}</dd>
        </div>
        <div className="tt-row">
          <dt>
            <Flag className="ic ic-sm" aria-hidden />
            Hạn chót
          </dt>
          <dd>
            {t.deadlineAt ? (
              <>
                {fmtWhen(t.deadlineAt)} <span className={cn('tt-muted', isOverdue(t) && 'tk-late')}> ({dueText(t.deadlineAt)})</span>
              </>
            ) : (
              <span className="tt-muted">Không có</span>
            )}
          </dd>
        </div>
        {t.details && (
          <div className="tt-row">
            <dt>
              <AlignLeft className="ic ic-sm" aria-hidden />
              Chi tiết
            </dt>
            <dd className="tk-details">{t.details}</dd>
          </div>
        )}
      </dl>
      <Assignments t={t} manage={manage} me={user?.id ?? ''} />
    </article>
  );
}

function Assignments({ t, manage, me }: { t: TaskDetailDto; manage: boolean; me: string }) {
  const [picking, setPicking] = useState(false);
  const groups = useTaskGroups();
  const members = groups.data?.find((g) => g.id === t.group.id)?.members ?? [];
  const setAssignees = useSetAssignees();
  const toast = useToast();
  const [chosen, setChosen] = useState<string[]>([]);
  const done = t.assignees.reduce((n, a) => n + a.done, 0);
  const total = t.assignees.reduce((n, a) => n + a.total, 0);
  return (
    <section className="tk-assign" aria-labelledby={`tk-assign-${t.id}`}>
      <div className="tk-assign-head">
        <h3 id={`tk-assign-${t.id}`}>Phân công</h3>
        {total > 0 && <Progress done={done} total={total} label="Cả nhiệm vụ" />}
        {manage && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-expanded={picking}
            onClick={() => {
              setChosen(t.assignees.map((a) => a.person.id));
              setPicking((p) => !p);
            }}
          >
            <UserPlus className="ic ic-sm" />
            Giao việc
          </button>
        )}
      </div>
      {picking && (
        <div className="tk-pick">
          <p className="tt-muted">Chọn thành viên nhận nhiệm vụ. Bỏ chọn một người sẽ xoá các việc của họ trong nhiệm vụ này.</p>
          <ul>
            {members.map((m) => (
              <li key={m.id}>
                <label>
                  <input type="checkbox" checked={chosen.includes(m.id)} onChange={() => setChosen((l) => (l.includes(m.id) ? l.filter((x) => x !== m.id) : [...l, m.id]))} />
                  <Avatar name={m.name} src={m.avatarUrl} size="xs" />
                  {m.name}
                </label>
              </li>
            ))}
          </ul>
          <div className="tk-pick-foot">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicking(false)}>
              Huỷ
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={setAssignees.isPending}
              onClick={() =>
                setAssignees.mutate({ id: t.id, userIds: chosen }, { onSuccess: () => setPicking(false), onError: (e) => toast.error('Chưa giao được việc', toApiError(e).message) })
              }
            >
              <Check className="ic ic-sm" />
              Lưu phân công
            </button>
          </div>
        </div>
      )}
      {t.assignees.length === 0 ? (
        <p className="tk-empty">{manage ? 'Chưa giao cho ai. Bấm “Giao việc” để chọn thành viên.' : 'Nhiệm vụ chưa được giao cho ai.'}</p>
      ) : (
        <div className="tk-people">
          {t.assignees.map((a) => (
            <Person key={a.person.id} t={t} a={a} canEdit={manage || a.person.id === me} isMe={a.person.id === me} />
          ))}
        </div>
      )}
    </section>
  );
}

function Person({ t, a, canEdit, isMe }: { t: TaskDetailDto; a: TaskDetailDto['assignees'][number]; canEdit: boolean; isMe: boolean }) {
  const add = useAddWork();
  const del = useDeleteWork();
  const toggle = useToggleWork(t.id);
  const toast = useToast();
  const [title, setTitle] = useState('');
  const fail = (e: unknown) => toast.error('Chưa lưu được', toApiError(e).message);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    add.mutate({ id: t.id, userId: a.person.id, title: title.trim() }, { onSuccess: () => setTitle(''), onError: fail });
  };
  return (
    <div className={cn('tk-person', isMe && 'is-me')}>
      <div className="tk-person-head">
        <Avatar name={a.person.name} src={a.person.avatarUrl} size="sm" />
        <b>
          {a.person.name}
          {isMe && <span className="tk-me"> (bạn)</span>}
        </b>
        <Progress done={a.done} total={a.total} label={`Tiến độ của ${a.person.name}`} />
      </div>
      {a.work.length > 0 && (
        <ul className="tk-work">
          {a.work.map((w) => {
            const sd = w.subtasks.filter((s) => s.done).length;
            return (
              <li key={w.id} className="tk-big">
                <div className="tk-line">
                  {w.subtasks.length ? (
                    <span className={cn('tk-ring', w.done && 'is-done')} aria-hidden>
                      {w.done ? <Check className="ic ic-xs" /> : null}
                    </span>
                  ) : (
                    <input type="checkbox" className="tk-check" checked={w.done} disabled={!canEdit} onChange={(e) => toggle.mutate({ workId: w.id, done: e.target.checked }, { onError: fail })} aria-label={`Xong: ${w.title}`} />
                  )}
                  <span className={cn('tk-title', w.done && 'is-done')}>{w.title}</span>
                  {w.subtasks.length > 0 && <span className="tk-mini">{`${sd}/${w.subtasks.length}`}</span>}
                  {canEdit && (
                    <button type="button" className="btn btn-ghost btn-icon btn-sm tk-del" aria-label={`Xoá việc ${w.title}`} onClick={() => del.mutate(w.id, { onError: fail })}>
                      <Trash2 className="ic ic-xs" />
                    </button>
                  )}
                </div>
                {w.subtasks.length > 0 && (
                  <ul className="tk-subs">
                    {w.subtasks.map((s) => (
                      <li key={s.id} className="tk-line">
                        <input type="checkbox" className="tk-check" checked={s.done} disabled={!canEdit} onChange={(e) => toggle.mutate({ workId: s.id, done: e.target.checked }, { onError: fail })} aria-label={`Xong: ${s.title}`} />
                        <span className={cn('tk-title', s.done && 'is-done')}>{s.title}</span>
                        {canEdit && (
                          <button type="button" className="btn btn-ghost btn-icon btn-sm tk-del" aria-label={`Xoá việc nhỏ ${s.title}`} onClick={() => del.mutate(s.id, { onError: fail })}>
                            <Trash2 className="ic ic-xs" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {canEdit && <AddSub taskId={t.id} userId={a.person.id} parentId={w.id} />}
              </li>
            );
          })}
        </ul>
      )}
      {canEdit && (
        <form className="tk-add" onSubmit={submit}>
          <input className="input input-sm" placeholder="Thêm việc lớn, ví dụ Làm slide phần 2" value={title} onChange={(e) => setTitle(e.target.value)} aria-label={`Thêm việc lớn cho ${a.person.name}`} maxLength={200} />
          <button type="submit" className="btn btn-secondary btn-sm" disabled={!title.trim() || add.isPending}>
            <Plus className="ic ic-sm" />
            Thêm
          </button>
        </form>
      )}
      {!canEdit && a.work.length === 0 && <p className="tk-empty">Chưa có việc nào.</p>}
    </div>
  );
}

function AddSub({ taskId, userId, parentId }: { taskId: string; userId: string; parentId: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const add = useAddWork();
  const toast = useToast();
  if (!open)
    return (
      <button type="button" className="tk-addsub" onClick={() => setOpen(true)}>
        <Plus className="ic ic-xs" aria-hidden />
        Việc nhỏ
      </button>
    );
  return (
    <form
      className="tk-add is-sub"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        add.mutate({ id: taskId, userId, parentId, title: title.trim() }, { onSuccess: () => setTitle(''), onError: (er) => toast.error('Chưa lưu được', toApiError(er).message) });
      }}
    >
      <input className="input input-sm" autoFocus placeholder="Việc nhỏ" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false))} aria-label="Thêm việc nhỏ" maxLength={200} />
      <button type="submit" className="btn btn-secondary btn-sm" disabled={!title.trim() || add.isPending}>
        Thêm
      </button>
    </form>
  );
}

/** "Xem ngay": the task's link (a Canva deck, a form), in a new tab. */
export function TaskLink({ link, className }: { link: string | null; className?: string }) {
  if (!link) return null;
  return (
    <a className={cn('btn btn-primary', className)} href={link} target="_blank" rel="noopener noreferrer">
      <ExternalLink className="ic ic-sm" aria-hidden />
      Xem ngay
      <span className="sr-only"> (mở trong tab mới)</span>
    </a>
  );
}
