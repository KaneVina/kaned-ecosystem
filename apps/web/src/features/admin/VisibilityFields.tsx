import { useState, type KeyboardEvent } from 'react';
import { Globe2, Link2, Lock, Plus, UserPlus, X } from 'lucide-react';
import { VISIBILITY_LABELS, type Visibility } from '@kaned/shared';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/cn';
import { toApiError } from '@/lib/api';
import { useToast } from '@/providers/ToastProvider';
import { useAddViewers, useRemoveViewer, useViewers } from './api';

/*
 * Who can open a document or deck: Công khai (listed everywhere), Không công
 * khai (only with the link) or Riêng tư (only the accounts added here, plus
 * staff and the uploader). Independent of "lưu hành nội bộ".
 */

const ICONS = { public: Globe2, unlisted: Link2, private: Lock } as const;

export function VisibilityFields({
  value,
  onChange,
  kind,
  itemId,
}: {
  value: Visibility;
  onChange: (v: Visibility) => void;
  kind: 'document' | 'deck';
  itemId?: string | null;
}) {
  return (
    <div className="vis">
      <div className="vis-opts" role="radiogroup" aria-label="Ai được xem">
        {(Object.keys(VISIBILITY_LABELS) as Visibility[]).map((v) => {
          const Icon = ICONS[v];
          return (
            <button key={v} type="button" role="radio" aria-checked={value === v} className={cn('vis-opt', `is-${v}`, value === v && 'is-on')} onClick={() => onChange(v)}>
              <span className="vis-ic">
                <Icon className="ic" />
              </span>
              <b>{VISIBILITY_LABELS[v].label}</b>
              <small>{VISIBILITY_LABELS[v].hint}</small>
            </button>
          );
        })}
      </div>
      {value === 'private' &&
        (itemId ? (
          <ViewersManager kind={kind} itemId={itemId} />
        ) : (
          <p className="vis-note">Lưu xong rồi mở lại để thêm email những người được xem.</p>
        ))}
      {value === 'unlisted' && <p className="vis-note">Không hiện trong thư viện, tìm kiếm, trang môn học hay trợ lý Kai. Ai có link vẫn mở được.</p>}
    </div>
  );
}

function ViewersManager({ kind, itemId }: { kind: 'document' | 'deck'; itemId: string }) {
  const { data: viewers = [], isLoading } = useViewers(kind, itemId);
  const add = useAddViewers(kind, itemId);
  const remove = useRemoveViewer(kind, itemId);
  const toast = useToast();
  const [text, setText] = useState('');
  const emails = text.split(/[\s,;]+/).map((s) => s.trim()).filter((s) => /.+@.+\..+/.test(s));

  const submit = async () => {
    if (!emails.length) return;
    try {
      const r = await add.mutateAsync(emails);
      setText(r.notFound.join(', '));
      if (r.added) toast.success('Đã thêm người xem', `${r.added} tài khoản được xem nội dung này.`);
      if (r.notFound.length) toast.error('Chưa có tài khoản Kaned', `${r.notFound.join(', ')} — họ cần đăng ký trước.`);
    } catch (e) {
      toast.error('Không thêm được', toApiError(e).message);
    }
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void submit();
    }
  };

  return (
    <div className="vis-people">
      <label className="vis-add">
        <UserPlus className="ic ic-sm" />
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} placeholder="Email tài khoản Kaned, có thể dán nhiều email cách nhau bởi dấu phẩy" aria-label="Thêm email người được xem" />
        <button type="button" className="btn btn-primary btn-sm" disabled={!emails.length || add.isPending} onClick={() => void submit()}>
          <Plus className="ic ic-sm" />
          Thêm{emails.length > 1 ? ` ${emails.length}` : ''}
        </button>
      </label>
      <p className="vis-count">
        {isLoading ? 'Đang tải…' : viewers.length ? `${viewers.length} người được xem` : 'Chưa có ai: chỉ quản trị viên, kiểm duyệt viên và người đăng xem được.'}
      </p>
      {viewers.length > 0 && (
        <ul className="vis-list">
          {viewers.map((v) => (
            <li key={v.userId}>
              <Avatar name={v.name} src={v.avatarUrl} size="sm" />
              <span className="vis-who">
                <b>{v.name}</b>
                <small>{v.email}</small>
              </span>
              <button type="button" className="icon-btn" aria-label={`Bỏ ${v.name}`} title="Bỏ quyền xem" disabled={remove.isPending} onClick={() => remove.mutate(v.userId)}>
                <X className="ic ic-sm" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
