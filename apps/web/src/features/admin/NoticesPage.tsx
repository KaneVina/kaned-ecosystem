import { useEffect, useMemo, useState } from 'react';
import { Pick } from '@/components/ui/Pick';
import { Eye, ExternalLink, Megaphone, Pencil, Pin, Plus, Trash2 } from 'lucide-react';
import { NOTICE_KINDS, NOTICE_KIND_LABELS, noticeInputSchema, type NoticeDto, type NoticeKind } from '@kaned/shared';
import { Field } from '@/components/ui/Field';
import { Avatar } from '@/components/ui/Avatar';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { fmtInt, fmtRelative } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Countdown, fmtDeadline, KindChip } from '@/features/notices/parts';
import { useDeleteNotice, useNoticeReaders, useNoticesAdmin, useSaveNotice, useUniversitiesAdmin } from './api';
import { ActionMenu, AdminHead, ConfirmDialog, EmptyBlock, EmptyRow, Sheet, TableSkeleton, type ConfirmState } from './ui';
import { MdToolbar, MiniMd } from '@/components/ui/MiniMd';
import { useAdminCrumbs } from './AdminShell';

/** Admin: post academic notices to the learner dashboard and see who read them. */
/** The description grows with its text, so only the sheet scrolls (no box inside a box). */
const grow = (el: HTMLTextAreaElement) => {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + 2}px`;
};

export function NoticesPage() {
  const toast = useToast();
  const { data, isLoading } = useNoticesAdmin();
  const remove = useDeleteNotice();
  const [editing, setEditing] = useState<NoticeDto | null>(null);
  const [creating, setCreating] = useState(false);
  const [readersOf, setReadersOf] = useState<NoticeDto | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [show, setShow] = useState<'live' | 'past' | 'all'>('live');
  useAdminCrumbs([{ label: 'Bảng tin học vụ' }]);

  const list = useMemo(() => {
    const now = Date.now();
    return (data ?? []).filter((n) => (show === 'all' ? true : show === 'live' ? new Date(n.deadline).getTime() > now : new Date(n.deadline).getTime() <= now));
  }, [data, show]);

  const askDelete = (n: NoticeDto) =>
    setConfirm({
      title: `Xoá thông báo "${n.title}"?`,
      body: 'Thông báo biến mất khỏi trang tổng quan của người học, cùng danh sách ai đã đọc.',
      confirmLabel: 'Xoá thông báo',
      run: () =>
        remove.mutateAsync(n.id).then(
          () => toast.success('Đã xoá thông báo', n.title),
          (e) => {
            toast.error('Không xoá được', toApiError(e).message);
            throw e;
          },
        ),
    });

  return (
    <>
      <AdminHead
        title="Bảng tin học vụ"
        count={data?.length}
        description="Thông báo hiện ở trang Tổng quan của người học, có đếm ngược đến hạn chót. Người học đánh dấu đã đọc, bạn xem được ai đã đọc."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <Plus className="ic" />
            Đăng thông báo
          </button>
        }
      />
      <section className="adm-panel">
        <div className="adm-toolbar">
          <div className="seg" role="group" aria-label="Lọc theo hạn">
            {(
              [
                ['live', 'Còn hạn'],
                ['past', 'Đã hết hạn'],
                ['all', 'Tất cả'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="adm-table-wrap">
          <table className="adm-table is-clickable">
            <thead>
              <tr>
                <th>Thông báo</th>
                <th>Hạn chót</th>
                <th>Người đăng</th>
                <th>Đã đọc</th>
                <th className="w-menu" aria-label="Thao tác" />
              </tr>
            </thead>
            {isLoading ? (
              <TableSkeleton cols={5} rows={4} />
            ) : !list.length ? (
              <EmptyRow cols={5}>
                <EmptyBlock
                  icon={Megaphone}
                  title={show === 'past' ? 'Chưa có thông báo nào hết hạn' : 'Chưa có thông báo nào'}
                  text="Đăng lịch thi, hạn đăng ký môn, hạn đóng học phí… để người học thấy ngay ở trang Tổng quan."
                  action={
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
                      <Plus className="ic" />
                      Đăng thông báo
                    </button>
                  }
                />
              </EmptyRow>
            ) : (
              <tbody>
                {list.map((n) => {
                  const pct = n.audience ? Math.round(((n.readCount ?? 0) / n.audience) * 100) : 0;
                  return (
                    <tr key={n.id} onClick={() => setEditing(n)}>
                      <td style={{ maxWidth: 0, width: '42%' }}>
                        <span className="cell-title nt-adm-title">
                          {n.pinned && <Pin className="ic ic-xs" aria-label="Đã ghim" />}
                          <span className="nt-adm-t" title={n.title}>
                            {n.title}
                          </span>
                        </span>
                        <span className="cell-sub nt-adm-sub">
                          <KindChip kind={n.kind} />
                          <span>{n.university ? `Chỉ ${n.university.code}` : 'Mọi người học'}</span>
                        </span>
                      </td>
                      <td>
                        <span className="cell-title" style={{ fontWeight: 500 }}>
                          {fmtDeadline(n.deadline)}
                        </span>
                        <span className="cell-sub">
                          <Countdown deadline={n.deadline} compact />
                        </span>
                      </td>
                      <td>
                        <span className="cell-title" style={{ fontWeight: 500 }}>
                          {n.author?.name ?? '—'}
                        </span>
                        <span className="cell-sub">{fmtRelative(n.createdAt)}</span>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <button type="button" className="nt-adm-read" onClick={() => setReadersOf(n)} title="Xem ai đã đọc">
                          <span>
                            <b>{fmtInt(n.readCount ?? 0)}</b>/{fmtInt(n.audience ?? 0)}
                          </span>
                          <i>
                            <i style={{ width: `${pct}%` }} />
                          </i>
                        </button>
                      </td>
                      <td className="w-menu" onClick={(e) => e.stopPropagation()}>
                        <ActionMenu
                          label={`Thao tác cho ${n.title}`}
                          items={[
                            { label: 'Sửa thông báo', icon: Pencil, onSelect: () => setEditing(n) },
                            { label: 'Xem ai đã đọc', icon: Eye, onSelect: () => setReadersOf(n) },
                            ...(n.link ? [{ label: 'Mở liên kết', icon: ExternalLink, onSelect: () => window.open(n.link!, '_blank', 'noopener') }] : []),
                            'separator' as const,
                            { label: 'Xoá thông báo', icon: Trash2, danger: true, onSelect: () => askDelete(n) },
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
      </section>
      <NoticeForm open={creating || Boolean(editing)} notice={editing} onClose={() => (setCreating(false), setEditing(null))} />
      <ReadersSheet notice={readersOf} onClose={() => setReadersOf(null)} />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

interface Draft {
  title: string;
  body: string;
  link: string;
  deadline: string;
  kind: NoticeKind;
  universityId: string;
  pinned: boolean;
}
/** 'YYYY-MM-DDTHH:mm' in local time, for <input type="datetime-local">. */
const localInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const toDraft = (n: NoticeDto | null): Draft =>
  n
    ? { title: n.title, body: n.body, link: n.link ?? '', deadline: localInput(new Date(n.deadline)), kind: n.kind, universityId: n.university?.id ?? '', pinned: n.pinned }
    : { title: '', body: '', link: '', deadline: '', kind: 'EXAM', universityId: '', pinned: false };

function NoticeForm({ open, notice, onClose }: { open: boolean; notice: NoticeDto | null; onClose: () => void }) {
  const toast = useToast();
  const save = useSaveNotice();
  const { data: universities = [] } = useUniversitiesAdmin();
  const [d, setD] = useState<Draft>(() => toDraft(null));
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!open) return;
    setD(toDraft(notice));
    setErrors({});
  }, [open, notice]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const deadline = d.deadline ? new Date(d.deadline).toISOString() : '';
    const parsed = noticeInputSchema.safeParse({ ...d, deadline, link: d.link.trim() || null, universityId: d.universityId || null });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      if (!d.deadline) next.deadline = 'Chọn hạn chót.';
      return setErrors(next);
    }
    try {
      await save.mutateAsync({ id: notice?.id, input: parsed.data });
      toast.success(notice ? 'Đã lưu thông báo' : 'Đã đăng thông báo', parsed.data.title);
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      if (apiErr.fields) setErrors(apiErr.fields);
      toast.error('Không lưu được', apiErr.message);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={notice ? 'Sửa thông báo' : 'Đăng thông báo học vụ'}
      description="Hiện ở trang Tổng quan của người học, có đếm ngược đến hạn chót."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={save.isPending}>
            Huỷ
          </button>
          <button type="submit" form="nt-form" className={cn('btn btn-primary', save.isPending && 'is-loading')} disabled={save.isPending}>
            {notice ? 'Lưu thay đổi' : 'Đăng thông báo'}
          </button>
        </>
      }
    >
      <form id="nt-form" className="sheet-section" onSubmit={submit} noValidate>
        <div className="form-grid">
          <Field label="Tiêu đề" htmlFor="nt-title" required error={errors.title} className="span-2">
            <input id="nt-title" className="input" maxLength={160} placeholder="Lịch thi cuối kỳ FA26 đợt 1" value={d.title} onChange={(e) => set('title', e.target.value)} />
          </Field>
          <div className="nt-pair span-2">
            <Field label="Loại học vụ" htmlFor="nt-kind" required error={errors.kind}>
              <Pick
                id="nt-kind"
                floating
                label="Loại học vụ"
                value={d.kind}
                options={NOTICE_KINDS.map((k) => ({ value: k, label: NOTICE_KIND_LABELS[k] }))}
                onChange={(k) => {
                  set('kind', k as NoticeKind);
                  // An announcement from Kaned is for every learner (still editable below).
                  if (k === 'SYSTEM') set('universityId', '');
                }}
              />
            </Field>
            <Field label="Hạn chót" htmlFor="nt-deadline" required error={errors.deadline}>
              <input id="nt-deadline" type="datetime-local" className="input" value={d.deadline} onChange={(e) => set('deadline', e.target.value)} />
            </Field>
            <p className="nt-pair-hint">Người học thấy đồng hồ đếm ngược đến hạn chót.</p>
          </div>
          <Field label="Mô tả" htmlFor="nt-body" required error={errors.body} className="span-2" hint="Bôi đen chữ rồi bấm B / I / U để định dạng; dòng bắt đầu bằng “- ” hoặc “1. ” thành danh sách.">
            <MdToolbar target="nt-body" value={d.body} onChange={(v) => set('body', v)} />
            <textarea
              id="nt-body"
              className="textarea nt-grow"
              rows={6}
              maxLength={4000}
              value={d.body}
              onChange={(e) => {
                set('body', e.target.value);
                grow(e.target);
              }}
              ref={(el) => el && grow(el)}
              placeholder="Sinh viên xem lịch thi trên FAP, mang thẻ sinh viên khi vào phòng thi…"
            />
            {d.body.trim() && (
              <div className="nt-preview">
                <span>Xem trước</span>
                <MiniMd text={d.body} />
              </div>
            )}
          </Field>
          <Field label="Liên kết" htmlFor="nt-link" error={errors.link} className="span-2" hint="Trang chi tiết, form đăng ký hoặc văn bản gốc.">
            <input id="nt-link" type="url" className="input" placeholder="https://" value={d.link} onChange={(e) => set('link', e.target.value)} />
          </Field>
          <Field label="Hiện cho" htmlFor="nt-uni" className="span-2" hint={d.kind === 'SYSTEM' ? 'Thông báo hệ thống hiện là “từ Kaned”.' : undefined}>
            <Pick
              id="nt-uni"
              floating
              label="Hiện cho"
              value={d.universityId}
              options={[{ value: '', label: 'Mọi người học' }, ...universities.map((u) => ({ value: u.id, label: `Chỉ sinh viên ${u.code} · ${u.nameVi}` }))]}
              onChange={(v) => set('universityId', v)}
            />
          </Field>
          <label className="check-row span-2">
            <input type="checkbox" checked={d.pinned} onChange={(e) => set('pinned', e.target.checked)} />
            <span>
              <b>Ghim lên đầu</b>
              <small>Luôn đứng đầu bảng tin, bất kể hạn chót.</small>
            </span>
          </label>
        </div>
      </form>
    </Sheet>
  );
}

function ReadersSheet({ notice, onClose }: { notice: NoticeDto | null; onClose: () => void }) {
  const { data, isLoading } = useNoticeReaders(notice?.id ?? null);
  const pct = notice?.audience ? Math.round(((data?.length ?? notice.readCount ?? 0) / notice.audience) * 100) : 0;
  return (
    <Sheet open={Boolean(notice)} onClose={onClose} title="Ai đã đọc" description={notice?.title}>
      {notice && (
        <div className="sheet-section">
          <div className="nt-readers-sum">
            <b>{fmtInt(data?.length ?? notice.readCount ?? 0)}</b>
            <span>
              trên {fmtInt(notice.audience ?? 0)} người học đã đánh dấu đã đọc ({pct}%)
            </span>
            <i>
              <i style={{ width: `${pct}%` }} />
            </i>
          </div>
          {isLoading ? (
            <p className="cell-sub">Đang tải…</p>
          ) : !data?.length ? (
            <p className="nt-readers-empty">Chưa ai đánh dấu đã đọc.</p>
          ) : (
            <ul className="nt-readers">
              {data.map((r) => (
                <li key={r.user.id}>
                  <Avatar name={r.user.name} src={r.user.avatarUrl} size="sm" />
                  <span className="nt-readers-who">
                    <b>{r.user.name}</b>
                    <small>{r.user.email}</small>
                  </span>
                  <time title={new Date(r.readAt).toLocaleString('vi-VN')}>{fmtRelative(r.readAt)}</time>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Sheet>
  );
}
