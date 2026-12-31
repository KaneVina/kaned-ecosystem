import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { TranscriptSummaryDto } from '@kaned/shared';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { useDeleteTranscript } from './api';
import { forgetFile } from './files';

type Named = Pick<TranscriptSummaryDto, 'id' | 'title'>;
/** Asks before a saved transcript is deleted, then deletes it. Put `dialog` on the page and call `ask`. */
export function useRemove(onGone?: () => void) {
  const toast = useToast();
  const remove = useDeleteTranscript();
  const [target, setTarget] = useState<Named | null>(null);
  const [open, setOpen] = useState(false);
  const confirm = () => {
    if (!target) return;
    remove.mutate(target.id, {
      onSuccess: () => {
        forgetFile(target.id);
        setOpen(false);
        onGone?.();
        toast.success('Đã xoá hẳn bản lời thoại');
      },
      onError: (e) => toast.error('Chưa xoá được', toApiError(e).message),
    });
  };
  const dialog = (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      size="sm"
      title="Xoá bản lời thoại này?"
      description={target ? `“${target.title}” sẽ bị xoá hẳn khỏi Kaned và không lấy lại được. Tệp trên máy bạn không bị ảnh hưởng.` : undefined}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
            Giữ lại
          </button>
          <button type="button" className="btn btn-danger" onClick={confirm} disabled={remove.isPending}>
            <Trash2 className="ic ic-sm" /> Xoá hẳn
          </button>
        </>
      }
    />
  );
  return {
    ask: (t: Named) => {
      setTarget(t);
      setOpen(true);
    },
    dialog,
  };
}
