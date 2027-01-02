import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ClipboardList, Crown, ExternalLink, Eye, LogOut, Plus, Search, Settings2, Shield, Trash2, UserMinus, UserPlus, Users } from 'lucide-react';
import {
  GROUP_ROLE_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  canManageGroup,
  isOverdue,
  isoToVnLocal,
  typeLetterOf,
  type TaskDto,
  type TaskGroupDto,
  type TaskStatus,
} from '@kaned/shared';
import { AskSure } from '@/components/ui/Ask';
import { Modal } from '@/components/ui/Modal';
import { Avatar } from '@/components/ui/Avatar';
import { ErrorState } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { toApiError } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { useAddMember, useCreateGroup, useCreateTask, useDeleteGroup, usePeopleSearch, useRemoveMember, useSetRole, useTaskGroups, useTaskTypeAdmin, useTaskTypes, useTasks, useUpdateTask } from './api';
import { Progress, TaskStatusBadge, dueText, fmtWhen, fmtWhenShort } from './TaskDetail';
import { Picker } from '@/components/ui/Picker';

/** The learner's tasks across their groups: a table (cards on phones), with groups and new tasks one click away. */
export function TasksTab({ onOpen, narrow }: { onOpen: (id: string) => void; narrow: boolean }) {
  const { user } = useAuth();
  const tasks = useTasks();
  const groups = useTaskGroups();
  const types = useTaskTypes();
  const [group, setGroup] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState<TaskStatus | 'OVERDUE' | ''>('');
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const managed = (groups.data ?? []).filter((g) => canManageGroup(g.myRole));
  const rows = useMemo(
    () =>
      (tasks.data ?? []).filter(
        (t) => (!group || t.group.id === group) && (!type || t.type.letter === type) && (!status || (status === 'OVERDUE' ? isOverdue(t) : t.status === status)),
      ),
    [tasks.data, group, type, status],
  );

  const toolbar = (
    <div className="tk-toolbar">
      <div className="tt-exam-filters" role="group" aria-label="Lọc nhiệm vụ">
        <label>
          <span>Nhóm</span>
          <Picker className="select select-sm" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">Tất cả nhóm</option>
            {(groups.data ?? []).map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </Picker>
        </label>
        <label>
          <span>Loại</span>
          <Picker className="select select-sm" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Tất cả loại</option>
            {(types.data ?? []).map((t) => (
              <option key={t.letter} value={t.letter}>
                {t.name} (T{t.letter})
              </option>
            ))}
          </Picker>
        </label>
        <label>
          <span>Trạng thái</span>
          <Picker className="select select-sm" value={status} onChange={(e) => setStatus(e.target.value as TaskStatus | 'OVERDUE' | '')}>
            <option value="">Mọi trạng thái</option>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TASK_STATUS_LABELS[s]}
              </option>
            ))}
            <option value="OVERDUE">Quá hạn</option>
          </Picker>
        </label>
      </div>
      <div className="tk-actions">
        {user?.role === 'ADMIN' && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTypesOpen(true)}>
            <Settings2 className="ic ic-sm" />
            Loại nhiệm vụ
          </button>
        )}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setManaging(true)}>
          <Users className="ic ic-sm" />
          Nhóm của tôi{groups.data?.length ? ` (${groups.data.length})` : ''}
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)} disabled={!managed.length} title={managed.length ? undefined : 'Tạo nhóm (hoặc được làm phó nhóm) để tạo nhiệm vụ'}>
          <Plus className="ic ic-sm" />
          Tạo nhiệm vụ
        </button>
      </div>
    </div>
  );

  let body;
  if ((tasks.isError && !tasks.data) || (groups.isError && !groups.data)) body = <ErrorState description={toApiError(tasks.error ?? groups.error).message} onRetry={() => (void tasks.refetch(), void groups.refetch())} />;
  else if (!tasks.data || !groups.data)
    body = (
      <div className="tt-skel" aria-busy="true" aria-label="Đang tải nhiệm vụ">
        <div className="tt-skel-card" />
        <div className="tt-skel-card" />
      </div>
    );
  else if (!groups.data.length)
    body = (
      <div className="tt-blank">
        <Users className="ic" aria-hidden />
        <h3>Bạn chưa ở nhóm nào</h3>
        <p>Tạo nhóm học tập, thêm bạn bè vào, rồi giao nhiệm vụ: thuyết trình, phản biện, bài tập, họp nhóm, kiểm tra. Người tạo nhóm là trưởng nhóm.</p>
        <button type="button" className="btn btn-primary" onClick={() => setManaging(true)}>
          <Plus className="ic ic-sm" />
          Tạo nhóm
        </button>
      </div>
    );
  else if (!tasks.data.length)
    body = (
      <div className="tt-blank is-quiet">
        <ClipboardList className="ic" aria-hidden />
        <h3>Chưa có nhiệm vụ nào</h3>
        <p>{managed.length ? 'Tạo nhiệm vụ đầu tiên cho nhóm. Mỗi nhiệm vụ có mã riêng như TT-001.' : 'Khi trưởng nhóm hoặc phó nhóm tạo nhiệm vụ, chúng sẽ hiện ở đây.'}</p>
        {managed.length > 0 && (
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <Plus className="ic ic-sm" />
            Tạo nhiệm vụ
          </button>
        )}
      </div>
    );
  else if (!rows.length) body = <p className="tt-agenda-empty">Không có nhiệm vụ nào khớp bộ lọc.</p>;
  else if (narrow)
    body = (
      <ul className="tk-cards">
        {rows.map((t) => (
          <li key={t.id}>
            <TaskCard t={t} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    );
  else
    body = (
      <div className="tt-exam-wrap">
        <table className="tt-exam-table tk-table">
          <caption className="sr-only">Nhiệm vụ của các nhóm bạn</caption>
          <thead>
            <tr>
              <th scope="col">Mã</th>
              <th scope="col">Nội dung</th>
              <th scope="col">Thời gian</th>
              <th scope="col">Hạn chót</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">Tiến độ</th>
              <th scope="col">
                <span className="sr-only">Mở</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} className={cn(isOverdue(t) && 'is-overdue', t.status === 'DONE' && 'is-past')} onClick={() => onOpen(t.id)}>
                <th scope="row" className="tt-exam-date">
                  <b className="tk-code-cell">{t.code}</b>
                  <small>{t.type.name}</small>
                </th>
                <td className="tk-content-cell">
                  {t.content}
                  <small className="tt-exam-name">{t.group.name}</small>
                </td>
                <td className="tt-num">{fmtWhenShort(t.eventAt) ?? <span className="tt-muted">—</span>}</td>
                <td className="tt-num">
                  {t.deadlineAt ? (
                    <>
                      {fmtWhenShort(t.deadlineAt)}
                      <small className={cn('tt-exam-name', isOverdue(t) && 'tk-late')}>{t.status === 'DONE' ? 'đã xong' : dueText(t.deadlineAt)}</small>
                    </>
                  ) : (
                    <span className="tt-muted">—</span>
                  )}
                </td>
                <td>
                  <TaskStatusBadge task={t} />
                </td>
                <td>
                  <Progress done={t.done} total={t.total} label={`Tiến độ ${t.code}`} />
                </td>
                <td className="tk-row-acts" onClick={(e) => e.stopPropagation()}>
                  <RowActions t={t} onOpen={onOpen} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

  return (
    <div className="tt-exams">
      {toolbar}
      {body}
      <TaskForm open={creating} onClose={() => setCreating(false)} groups={managed} onCreated={onOpen} />
      <GroupsModal open={managing} onClose={() => setManaging(false)} />
      {user?.role === 'ADMIN' && <TypesModal open={typesOpen} onClose={() => setTypesOpen(false)} />}
    </div>
  );
}

/** Two separate targets: the link opens in a new tab without opening the detail; the eye opens the detail. */
function RowActions({ t, onOpen }: { t: TaskDto; onOpen: (id: string) => void }) {
  return (
    <span className="tk-acts">
      {t.link ? (
        <a className="btn btn-secondary btn-sm tk-go" href={t.link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} aria-label={`Xem ngay ${t.code} (mở trong tab mới)`}>
          <ExternalLink className="ic ic-sm" aria-hidden />
          Xem ngay
        </a>
      ) : (
        <span className="tk-go-none" aria-hidden />
      )}
      <button
        type="button"
        className="btn btn-ghost btn-icon btn-sm"
        aria-label={`Xem chi tiết ${t.code}`}
        onClick={(e) => {
          e.stopPropagation();
          onOpen(t.id);
        }}
      >
        <Eye className="ic ic-sm" />
      </button>
    </span>
  );
}

function TaskCard({ t, onOpen }: { t: TaskDto; onOpen: (id: string) => void }) {
  return (
    <div className={cn('tk-card', isOverdue(t) && 'is-overdue')}>
      <button type="button" className="tk-card-main" onClick={() => onOpen(t.id)} aria-label={`${t.code}: ${t.content}`}>
        <span className="tk-card-top">
          <b className="tk-code-cell">{t.code}</b>
          <TaskStatusBadge task={t} />
        </span>
        <span className="tk-card-text">{t.content}</span>
        <span className="tt-muted">
          {t.group.name}
          {t.deadlineAt ? `, hạn ${fmtWhen(t.deadlineAt)}` : ''}
        </span>
        <Progress done={t.done} total={t.total} label={`Tiến độ ${t.code}`} />
      </button>
      <RowActions t={t} onOpen={onOpen} />
    </div>
  );
}

/* ─────────────────────────────── create a task ─────────────────────────────── */

export function TaskForm({ open, onClose, groups, onCreated }: { open: boolean; onClose: () => void; groups: TaskGroupDto[]; onCreated: (id: string) => void }) {
  const types = useTaskTypes();
  const create = useCreateTask();
  const toast = useToast();
  const blank = () => ({ groupId: groups[0]?.id ?? '', typeLetter: 'T', content: '', details: '', eventAt: '', deadlineAt: '', status: 'NOT_STARTED' as TaskStatus, link: '' });
  const [d, setD] = useState(blank);
  const [err, setErr] = useState<Record<string, string>>({});
  // Start each opening fresh, on the first group the learner runs (the list may arrive after the first render).
  useEffect(() => {
    if (open) {
      setD(blank());
      setErr({});
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const f = (k: keyof ReturnType<typeof blank>) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!d.groupId) errors.groupId = 'Chọn nhóm.';
    if (d.content.trim().length < 2) errors.content = 'Nhập nội dung nhiệm vụ.';
    if (d.link && !/^https?:\/\//i.test(d.link)) errors.link = 'Link phải bắt đầu bằng http:// hoặc https://';
    setErr(errors);
    if (Object.keys(errors).length) return;
    create.mutate(
      { ...d, details: d.details || null, eventAt: d.eventAt || null, deadlineAt: d.deadlineAt || null, link: d.link || null },
      {
        onSuccess: (t) => {
          toast.success(`Đã tạo ${t.code}`, t.content);
          setD(blank());
          onClose();
          onCreated(t.id);
        },
        onError: (er) => {
          const a = toApiError(er);
          setErr(a.fields ?? {});
          toast.error('Chưa tạo được nhiệm vụ', a.message);
        },
      },
    );
  };
  const letter = d.typeLetter;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tạo nhiệm vụ"
      description={`Mã được tạo tự động theo loại, ví dụ T${letter}-001, và không đổi sau khi tạo.`}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Huỷ
          </button>
          <button type="submit" form="tk-form" className="btn btn-primary" disabled={create.isPending}>
            {create.isPending ? 'Đang tạo…' : 'Tạo nhiệm vụ'}
          </button>
        </>
      }
    >
      <form id="tk-form" className="tk-form" onSubmit={submit} noValidate>
        <label>
          <span className="label">Nhóm</span>
          <Picker className="select" {...f('groupId')} aria-invalid={Boolean(err.groupId)}>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </Picker>
          {err.groupId && <small className="tk-err">{err.groupId}</small>}
        </label>
        <label>
          <span className="label">Loại</span>
          <Picker className="select" {...f('typeLetter')}>
            {(types.data ?? []).map((t) => (
              <option key={t.letter} value={t.letter}>
                {t.name} (T{t.letter})
              </option>
            ))}
          </Picker>
        </label>
        <label className="is-wide">
          <span className="label">Nội dung</span>
          <input className="input" placeholder="Thuyết trình chương 3 – kiến trúc Android" maxLength={300} {...f('content')} aria-invalid={Boolean(err.content)} />
          {err.content && <small className="tk-err">{err.content}</small>}
        </label>
        <label>
          <span className="label">Thời gian</span>
          <input className="input" type="datetime-local" {...f('eventAt')} />
        </label>
        <label>
          <span className="label">Hạn chót</span>
          <input className="input" type="datetime-local" {...f('deadlineAt')} />
        </label>
        <label>
          <span className="label">Trạng thái</span>
          <Picker className="select" {...f('status')}>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TASK_STATUS_LABELS[s]}
              </option>
            ))}
          </Picker>
        </label>
        <label>
          <span className="label">Link “Xem ngay”</span>
          <input className="input" type="url" placeholder="https://www.canva.com/…" {...f('link')} aria-invalid={Boolean(err.link)} />
          {err.link && <small className="tk-err">{err.link}</small>}
        </label>
        <label className="is-wide">
          <span className="label">Chi tiết</span>
          <textarea className="textarea" rows={3} maxLength={4000} {...f('details')} />
        </label>
      </form>
    </Modal>
  );
}

/** Editing an existing task's main fields from its detail. */
export function TaskEditForm({ open, onClose, task }: { open: boolean; onClose: () => void; task: TaskDto }) {
  const update = useUpdateTask();
  const toast = useToast();
  const [d, setD] = useState({ content: task.content, details: task.details ?? '', eventAt: task.eventAt ? isoToVnLocal(task.eventAt) : '', deadlineAt: task.deadlineAt ? isoToVnLocal(task.deadlineAt) : '', link: task.link ?? '' });
  const f = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Sửa ${task.code}`}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Huỷ
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={update.isPending || d.content.trim().length < 2}
            onClick={() =>
              update.mutate(
                { id: task.id, input: { content: d.content, details: d.details || null, eventAt: d.eventAt || null, deadlineAt: d.deadlineAt || null, link: d.link || null } },
                { onSuccess: () => (toast.success('Đã lưu nhiệm vụ'), onClose()), onError: (e) => toast.error('Chưa lưu được', toApiError(e).message) },
              )
            }
          >
            Lưu
          </button>
        </>
      }
    >
      <div className="tk-form">
        <label className="is-wide">
          <span className="label">Nội dung</span>
          <input className="input" maxLength={300} {...f('content')} />
        </label>
        <label>
          <span className="label">Thời gian</span>
          <input className="input" type="datetime-local" {...f('eventAt')} />
        </label>
        <label>
          <span className="label">Hạn chót</span>
          <input className="input" type="datetime-local" {...f('deadlineAt')} />
        </label>
        <label className="is-wide">
          <span className="label">Link “Xem ngay”</span>
          <input className="input" type="url" {...f('link')} />
        </label>
        <label className="is-wide">
          <span className="label">Chi tiết</span>
          <textarea className="textarea" rows={3} {...f('details')} />
        </label>
      </div>
    </Modal>
  );
}

/* ─────────────────────────────── groups ─────────────────────────────── */

function GroupsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const groups = useTaskGroups();
  const create = useCreateGroup();
  const toast = useToast();
  const [name, setName] = useState('');
  return (
    <Modal open={open} onClose={onClose} title="Nhóm của tôi" description="Người tạo nhóm là trưởng nhóm và bổ nhiệm được phó nhóm. Trưởng nhóm và phó nhóm thêm thành viên, tạo và giao nhiệm vụ." size="xl">
      <form
        className="tk-newgroup"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length < 2) return;
          create.mutate({ name: name.trim() }, { onSuccess: () => (setName(''), toast.success('Đã tạo nhóm', 'Bạn là trưởng nhóm.')), onError: (er) => toast.error('Chưa tạo được nhóm', toApiError(er).message) });
        }}
      >
        <input className="input" placeholder="Tên nhóm mới, ví dụ Nhóm 3 – PRM393" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label="Tên nhóm mới" />
        <button type="submit" className="btn btn-primary" disabled={name.trim().length < 2 || create.isPending}>
          <Plus className="ic ic-sm" />
          Tạo nhóm
        </button>
      </form>
      <div className="tk-groups">
        {(groups.data ?? []).map((g) => (
          <GroupCard key={g.id} g={g} />
        ))}
        {groups.isSuccess && !groups.data.length && <p className="tt-muted">Chưa có nhóm nào.</p>}
      </div>
    </Modal>
  );
}

const ROLE_ICON = { LEADER: Crown, DEPUTY: Shield, MEMBER: null } as const;

function GroupCard({ g }: { g: TaskGroupDto }) {
  const { user } = useAuth();
  const toast = useToast();
  const setRole = useSetRole();
  const remove = useRemoveMember();
  const del = useDeleteGroup();
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fail = (e: unknown) => toast.error('Chưa làm được', toApiError(e).message);
  const manage = canManageGroup(g.myRole);
  return (
    <section className="tk-group" aria-label={`Nhóm ${g.name}`}>
      <header>
        <div>
          <h4>{g.name}</h4>
          <small>
            {g.members.length} thành viên, bạn là {GROUP_ROLE_LABELS[g.myRole].toLowerCase()}
          </small>
        </div>
        <div className="tk-group-acts">
          {manage && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
              <UserPlus className="ic ic-sm" />
              Thêm thành viên
            </button>
          )}
          {g.myRole === 'LEADER' ? (
            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Xoá nhóm ${g.name}`} onClick={() => setDeleting(true)}>
              <Trash2 className="ic ic-sm" />
            </button>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => user && remove.mutate({ id: g.id, userId: user.id }, { onError: fail })}>
              <LogOut className="ic ic-sm" />
              Rời nhóm
            </button>
          )}
        </div>
      </header>
      <AskSure
        open={deleting}
        onClose={() => setDeleting(false)}
        title="Xoá nhóm này?"
        description={`“${g.name}” cùng mọi nhiệm vụ của nhóm sẽ bị xoá với tất cả thành viên và không khôi phục được.`}
        action="Xoá nhóm"
        busy={del.isPending}
        onConfirm={() => del.mutate(g.id, { onSuccess: () => toast.success('Đã xoá nhóm', g.name), onError: fail, onSettled: () => setDeleting(false) })}
      />
      {adding && <AddPerson groupId={g.id} existing={g.members.map((m) => m.id)} onDone={() => setAdding(false)} />}
      <ul className="tk-members">
        {g.members.map((m) => {
          const Icon = ROLE_ICON[m.role];
          return (
            <li key={m.id}>
              <Avatar name={m.name} src={m.avatarUrl} size="sm" />
              <span className="tk-member-name">
                {m.name}
                {m.id === user?.id && <span className="tk-me"> (bạn)</span>}
                {m.studentCode && <small>{m.studentCode}</small>}
              </span>
              <span className={cn('tk-role', `is-${m.role.toLowerCase()}`)}>
                {Icon && <Icon className="ic ic-xs" aria-hidden />}
                {GROUP_ROLE_LABELS[m.role]}
              </span>
              <span className="tk-member-acts">
                {g.myRole === 'LEADER' && m.role !== 'LEADER' && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRole.mutate({ id: g.id, userId: m.id, role: m.role === 'DEPUTY' ? 'MEMBER' : 'DEPUTY' }, { onError: fail })}>
                    {m.role === 'DEPUTY' ? 'Bỏ phó nhóm' : 'Làm phó nhóm'}
                  </button>
                )}
                {manage && m.role !== 'LEADER' && m.id !== user?.id && !(g.myRole === 'DEPUTY' && m.role === 'DEPUTY') && (
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Xoá ${m.name} khỏi nhóm`} onClick={() => remove.mutate({ id: g.id, userId: m.id }, { onError: fail })}>
                    <UserMinus className="ic ic-sm" />
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AddPerson({ groupId, existing, onDone }: { groupId: string; existing: string[]; onDone: () => void }) {
  const [q, setQ] = useState('');
  const people = usePeopleSearch(q);
  const add = useAddMember();
  const toast = useToast();
  return (
    <div className="tk-addperson">
      <label className="tt-search">
        <Search className="ic ic-sm" aria-hidden />
        <span className="sr-only">Tìm người để thêm</span>
        <input className="input input-sm" autoFocus placeholder="Tên, email hoặc mã sinh viên" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onDone())} />
      </label>
      {q.trim().length >= 2 && (
        <ul className="tt-options" aria-label="Kết quả tìm">
          {(people.data ?? []).map((p) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={existing.includes(p.id) || add.isPending}
                onClick={() => add.mutate({ id: groupId, userId: p.id }, { onSuccess: () => (toast.success(`Đã thêm ${p.name}`), setQ('')), onError: (e) => toast.error('Chưa thêm được', toApiError(e).message) })}
              >
                <b>{p.name}</b>
                <small>{existing.includes(p.id) ? 'Đã ở trong nhóm' : (p.studentCode ?? 'Thêm vào nhóm')}</small>
              </button>
            </li>
          ))}
          {people.isSuccess && !people.data.length && <li className="tt-muted">Không tìm thấy ai.</li>}
        </ul>
      )}
    </div>
  );
}

/* ─────────────────────────────── task types (admin) ─────────────────────────────── */

function TypesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const types = useTaskTypes();
  const { create, remove } = useTaskTypeAdmin();
  const toast = useToast();
  const [name, setName] = useState('');
  const [letter, setLetter] = useState('');
  const [touched, setTouched] = useState(false);
  const suggested = typeLetterOf(name);
  const L = (touched ? letter : suggested).toUpperCase();
  const clash = types.data?.find((t) => t.letter === L);
  return (
    <Modal open={open} onClose={onClose} title="Loại nhiệm vụ" description="Chữ cái của loại đứng sau T trong mã nhiệm vụ (TT-001, TB-001). Mỗi chữ cái chỉ dùng cho một loại.">
      <ul className="tk-types">
        {(types.data ?? []).map((t) => (
          <li key={t.letter}>
            <span className="tk-type-letter">T{t.letter}</span>
            <span>{t.name}</span>
            {t.builtin ? (
              <small className="tt-muted">Có sẵn</small>
            ) : (
              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Xoá loại ${t.name}`} onClick={() => remove.mutate(t.letter, { onError: (e) => toast.error('Không xoá được', toApiError(e).message) })}>
                <Trash2 className="ic ic-sm" />
              </button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="tk-newtype"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || !/^[A-Z]$/.test(L) || clash) return;
          create.mutate(
            { name: name.trim(), letter: L },
            { onSuccess: () => (setName(''), setLetter(''), setTouched(false), toast.success('Đã thêm loại nhiệm vụ')), onError: (er) => toast.error('Chưa thêm được', toApiError(er).message) },
          );
        }}
      >
        <label>
          <span className="label">Tên loại</span>
          <input className="input" placeholder="Ví dụ Đọc sách" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </label>
        <label>
          <span className="label">Chữ cái</span>
          <input
            className="input tk-letter-input"
            value={L}
            maxLength={1}
            onChange={(e) => {
              setTouched(true);
              setLetter(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''));
            }}
            aria-invalid={Boolean(clash)}
            aria-describedby="tk-letter-hint"
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={!name.trim() || !/^[A-Z]$/.test(L) || Boolean(clash) || create.isPending}>
          Thêm
        </button>
        <small id="tk-letter-hint" className={cn('tk-letter-hint', clash && 'tk-err')}>
          {clash ? `Chữ ${L} đã dùng cho “${clash.name}”. Chọn chữ khác.` : L ? `Mã sẽ có dạng T${L}-001.` : 'Chữ cái đầu của tên, bỏ dấu.'}
        </small>
      </form>
    </Modal>
  );
}
