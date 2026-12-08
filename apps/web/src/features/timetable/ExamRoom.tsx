import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, X } from 'lucide-react';
import { http, toApiError } from '@/lib/api';
import { useToast } from '@/providers/ToastProvider';
import { RoomBadge } from './ItemCard';
import type { CalItem } from './model';

/** Exam rooms go by list, not by class: the learner types the room they were given. */
export function MyExamRoom({ it, compact }: { it: CalItem; compact?: boolean }) {
  const client = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(it.exam?.myRoom ?? '');
  const save = useMutation({
    mutationFn: async (room: string | null) => (await http.put(`/timetable/exams/${it.id}/room`, { room })).data,
    onSuccess: (_r, room) => {
      void client.invalidateQueries({ queryKey: ['timetable'] });
      toast.success(room ? `Đã lưu phòng thi ${room.toUpperCase()}` : 'Đã xoá phòng thi');
      setEditing(false);
    },
    onError: (e) => toast.error('Chưa lưu được phòng thi', toApiError(e).message),
  });
  if (!it.exam) return <RoomBadge it={it} />;
  if (editing)
    return (
      <form
        className="tt-myroom-form"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(value.trim() || null);
        }}
      >
        <input className="input input-sm" autoFocus maxLength={20} value={value} onChange={(e) => setValue(e.target.value.toUpperCase())} placeholder="Ví dụ G204" aria-label={`Phòng thi ${it.code}`} />
        <button type="submit" className="btn btn-primary btn-icon btn-sm" aria-label="Lưu phòng thi" disabled={save.isPending}>
          <Check className="ic ic-sm" />
        </button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Huỷ" onClick={() => (setEditing(false), setValue(it.exam?.myRoom ?? ''))}>
          <X className="ic ic-sm" />
        </button>
      </form>
    );
  return (
    // Inside a table row that opens the exam: typing a room must not open it.
    <span className="tt-myroom" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {it.room ? <RoomBadge it={it} /> : <span className="tt-muted">Chưa có phòng</span>}
      <button type="button" className="tt-myroom-edit" onClick={() => setEditing(true)} aria-label={it.exam.myRoom ? `Sửa phòng thi ${it.code}` : `Nhập phòng thi ${it.code}`}>
        {it.exam.myRoom ? <Pencil className="ic ic-xs" aria-hidden /> : compact ? 'Nhập' : 'Nhập phòng của bạn'}
      </button>
    </span>
  );
}
