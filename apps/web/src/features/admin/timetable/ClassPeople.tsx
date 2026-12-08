import { useState } from 'react';
import { Check, Pencil, Search, UserMinus, UserPlus, X } from 'lucide-react';
import type { ClassMemberDto, TimetableClassDetailDto } from '@kaned/shared';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/cn';
import { toApiError } from '@/lib/api';
import { useToast } from '@/providers/ToastProvider';
import { ConfirmDialog, useDebounced, type ConfirmState } from '../ui';
import { useClassMembers, useClassPeopleSearch, useRemoveClassMember, useSetClassMember } from './api';

type Person = { id: string; name: string; email: string; avatarUrl: string | null };

/**
 * Learners of a class. Staff add an account and say which subjects of the class it takes: all of them, or
 * only some (a learner retaking one subject with this class). The learner then sees those on their timetable.
 */
export function ClassPeople({ detail }: { detail: TimetableClassDetailDto }) {
  const c = detail.class;
  const members = useClassMembers(c.id);
  const remove = useRemoveClassMember(c.id);
  const toast = useToast();
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const found = useClassPeopleSearch(c.id, dq);
  const [editing, setEditing] = useState<Person | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const inClass = new Map((members.data ?? []).map((m) => [m.user.id, m]));
  const code = (id: string) => c.subjects.find((s) => s.id === id)?.code ?? '?';

  return (
    <div className="ttm">
      <div className="ttm-add">
        <label className="ttm-search">
          <Search className="ic ic-sm" aria-hidden />
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tài khoản theo tên hoặc email để thêm vào lớp" aria-label="Tìm tài khoản" />
        </label>
        {dq.length >= 2 && (
          <ul className="ttm-found" aria-live="polite">
            {found.isLoading ? (
              <li className="se-hint">Đang tìm…</li>
            ) : found.data?.length ? (
              found.data.map((p) => (
                <li key={p.id}>
                  <Avatar name={p.name} src={p.avatarUrl} size="sm" />
                  <span className="ttm-who">
                    <b>{p.name}</b>
                    <small>{p.email}</small>
                  </span>
                  {inClass.has(p.id) ? (
                    <span className="ttm-in">Đã trong lớp</span>
                  ) : (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => (setEditing(p), setQ(''))}>
                      <UserPlus className="ic ic-sm" />
                      Thêm
                    </button>
                  )}
                </li>
              ))
            ) : (
              <li className="se-hint">Không thấy tài khoản “{dq}” ở trường này.</li>
            )}
          </ul>
        )}
      </div>

      {editing && <SubjectChoice key={editing.id} detail={detail} person={editing} current={inClass.get(editing.id) ?? null} onDone={() => setEditing(null)} />}

      {members.isLoading ? (
        <div className="tta-skel" aria-busy="true" />
      ) : !members.data?.length ? (
        <div className="tta-empty">
          <UserPlus className="ic" aria-hidden />
          <p>
            <b>Lớp {c.code} chưa có sinh viên nào.</b>
            Tìm tài khoản ở trên để thêm. Sinh viên cũng có thể tự chọn lớp trong trang Thời khoá biểu của họ.
          </p>
        </div>
      ) : (
        <>
          <p className="ttm-count">{members.data.length} sinh viên</p>
          <ul className="ttm-list">
            {members.data.map((m) => (
              <li key={m.user.id} className="ttm-row">
                <Avatar name={m.user.name} src={m.user.avatarUrl} size="sm" />
                <span className="ttm-who">
                  <b>{m.user.name}</b>
                  <small>{m.user.email}</small>
                </span>
                <span className="ttm-subs">
                  {m.subjectIds ? m.subjectIds.map((id) => <span key={id} className="ttm-sub">{code(id)}</span>) : <span className="ttm-sub is-all">Tất cả môn</span>}
                </span>
                <span className="ttm-src">{m.byStaff ? 'Quản trị thêm' : 'Tự chọn'}</span>
                <span className="ttm-acts">
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Đổi môn của ${m.user.name}`} title="Đổi môn" onClick={() => setEditing(m.user)}>
                    <Pencil className="ic ic-sm" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm"
                    aria-label={`Bỏ ${m.user.name} khỏi lớp`}
                    title="Bỏ khỏi lớp"
                    onClick={() =>
                      setConfirm({
                        title: `Bỏ ${m.user.name} khỏi lớp ${c.code}?`,
                        body: 'Lịch của lớp này sẽ không còn hiện trên thời khoá biểu của sinh viên.',
                        confirmLabel: 'Bỏ khỏi lớp',
                        run: () => remove.mutateAsync(m.user.id, { onSuccess: () => toast.success(`Đã bỏ ${m.user.name} khỏi lớp`), onError: (e) => toast.error('Chưa bỏ được', toApiError(e).message) }),
                      })
                    }
                  >
                    <UserMinus className="ic ic-sm" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

/** All subjects of the class, or a chosen few. */
function SubjectChoice({ detail, person, current, onDone }: { detail: TimetableClassDetailDto; person: Person; current: ClassMemberDto | null; onDone: () => void }) {
  const c = detail.class;
  const save = useSetClassMember(c.id);
  const toast = useToast();
  const [all, setAll] = useState(!current?.subjectIds);
  const [picked, setPicked] = useState<Set<string>>(new Set(current?.subjectIds ?? []));
  const ok = all || picked.size > 0;
  const submit = () =>
    save.mutate(
      { userId: person.id, subjectIds: all ? null : [...picked] },
      {
        onSuccess: () => (toast.success(current ? `Đã đổi môn của ${person.name}` : `Đã thêm ${person.name} vào lớp ${c.code}`), onDone()),
        onError: (e) => toast.error('Chưa lưu được', toApiError(e).message),
      },
    );
  return (
    <div className="ttm-choice" role="group" aria-label={`Môn của ${person.name} trong lớp ${c.code}`}>
      <div className="ttm-choice-head">
        <Avatar name={person.name} src={person.avatarUrl} size="sm" />
        <span className="ttm-who">
          <b>{person.name}</b>
          <small>{current ? 'Đổi môn học trong lớp' : `Thêm vào lớp ${c.code}`}</small>
        </span>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Đóng" onClick={onDone}>
          <X className="ic ic-sm" />
        </button>
      </div>
      <div className="ttp-combo-opts">
        <label className={cn('ttp-opt', all && 'is-on')}>
          <input type="radio" name={`all-${person.id}`} checked={all} onChange={() => setAll(true)} />
          Tất cả môn <small>{c.subjects.length} môn</small>
        </label>
        <label className={cn('ttp-opt', !all && 'is-on')}>
          <input type="radio" name={`all-${person.id}`} checked={!all} onChange={() => setAll(false)} />
          Chọn một số môn
        </label>
      </div>
      {!all && (
        <div className="ttp-combo-opts">
          {c.subjects.map((s) => (
            <label key={s.id} className={cn('ttp-opt', picked.has(s.id) && 'is-on')}>
              <input
                type="checkbox"
                checked={picked.has(s.id)}
                onChange={() =>
                  setPicked((cur) => {
                    const n = new Set(cur);
                    if (n.has(s.id)) n.delete(s.id);
                    else n.add(s.id);
                    return n;
                  })
                }
              />
              {s.code}
            </label>
          ))}
        </div>
      )}
      <div className="tts-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
          Huỷ
        </button>
        <button type="button" className="btn btn-primary btn-sm" disabled={!ok || save.isPending} onClick={submit}>
          <Check className="ic ic-sm" />
          {current ? 'Lưu' : 'Thêm vào lớp'}
        </button>
      </div>
    </div>
  );
}
