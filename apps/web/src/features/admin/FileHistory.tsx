import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, History, Link2, Loader2, SearchX, Trash2 } from 'lucide-react';
import type { DocumentFileHistoryDto, FileDeleteResultDto, OrphanFileDto, OrphanScanDto } from '@kaned/shared';
import { Modal } from '@/components/ui/Modal';
import { ErrorState, EmptyState } from '@/components/ui/Feedback';
import { FileIcon } from '@/components/ui/FileBadge';
import { http, toApiError } from '@/lib/api';
import { fmtBytes } from '@/lib/format';
import { useToast } from '@/providers/ToastProvider';
import { ConfirmDialog, type ConfirmState } from './ui';

/** "5/12/2026 14:03" in Vietnam time, whatever the admin's own clock says. */
const vnTime = (iso: string) => new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const size = (b: number | null) => (b ? fmtBytes(b) : '—');
const key = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`);

export const fileHistoryKey = (id: string) => ['admin', 'document-files', id] as const;
export function useFileHistory(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: fileHistoryKey(id ?? ''),
    enabled: Boolean(id) && enabled,
    queryFn: async () => (await http.get<DocumentFileHistoryDto>(`/admin/documents/${id}/files`)).data,
  });
}

/** "Lịch sử tệp (n)" next to "Thay tệp", with the list: the file in use, then old versions newest first. */
export function FileHistoryButton({ documentId }: { documentId: string }) {
  const [open, setOpen] = useState(false);
  const q = useFileHistory(documentId);
  const n = q.data?.versions.length ?? 0;
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
        <History className="ic ic-sm" />
        Lịch sử tệp{n ? ` (${n})` : ''}
      </button>
      {open && <FileHistoryModal documentId={documentId} onClose={() => setOpen(false)} />}
    </>
  );
}

function FileHistoryModal({ documentId, onClose }: { documentId: string; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const q = useFileHistory(documentId);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const del = useMutation({
    mutationFn: async (body: { ids?: string[]; all?: boolean }) =>
      (await http.post<FileDeleteResultDto>(`/admin/documents/${documentId}/files/delete`, body, { headers: { 'Idempotency-Key': key() } })).data,
    onSuccess: (r) => {
      setPicked(new Set());
      void qc.invalidateQueries({ queryKey: fileHistoryKey(documentId) });
      if (r.deleted.length) toast.success(`Đã xoá vĩnh viễn ${r.deleted.length} bản`);
      if (r.failed.length) toast.error(`${r.failed.length} bản không xoá được`, r.failed[0]!.reason);
    },
    onError: (e) => toast.error('Không xoá được', toApiError(e).message),
  });
  const ask = (ids: string[] | 'all') =>
    setConfirm({
      title: ids === 'all' ? 'Xoá tất cả bản cũ?' : `Xoá vĩnh viễn ${ids.length} bản?`,
      body: 'Tệp sẽ bị xoá khỏi kho lưu trữ và không khôi phục được. Tệp đang dùng không bị ảnh hưởng.',
      confirmLabel: 'Xoá vĩnh viễn',
      run: () => del.mutateAsync(ids === 'all' ? { all: true } : { ids }),
    });
  const versions = q.data?.versions ?? [];
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Modal
      open
      onClose={onClose}
      title="Lịch sử tệp"
      description="Tệp cũ được giữ lại mỗi lần thay tệp. Chỉ quản trị viên xoá được, và xoá là vĩnh viễn."
      size="xl"
      footer={
        versions.length > 0 && (
          <>
            <button type="button" className="btn btn-secondary" disabled={!picked.size || del.isPending} onClick={() => ask([...picked])}>
              <Trash2 className="ic ic-sm" /> Xoá đã chọn ({picked.size})
            </button>
            <button type="button" className="btn btn-danger" disabled={del.isPending} onClick={() => ask('all')}>
              Xoá tất cả bản cũ
            </button>
          </>
        )
      }
    >
      {q.isLoading ? (
        <p className="fh-loading">
          <Loader2 className="ic ic-sm spin" /> Đang tải…
        </p>
      ) : q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : q.data ? (
        <ul className="fh-list">
          <li className="fh-row is-current">
            <span className="fh-pick" />
            <FileIcon format={q.data.current.format as never} size="sm" />
            <div className="fh-main">
              <b>
                Tệp hiện tại <span className="badge badge-green">Đang dùng</span>
              </b>
              <small>
                {q.data.current.format} · {size(q.data.current.bytes)} · cập nhật {vnTime(q.data.current.updatedAt)}
              </small>
            </div>
            <a className="btn btn-ghost btn-sm" href={q.data.current.fileUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="ic ic-sm" /> Mở
            </a>
          </li>
          {versions.length === 0 && <li className="fh-empty">Chưa có bản cũ nào.</li>}
          {versions.map((v) => (
            <li key={v.id} className="fh-row">
              <label className="fh-pick">
                <input type="checkbox" checked={picked.has(v.id)} onChange={() => toggle(v.id)} aria-label={`Chọn bản thay lúc ${vnTime(v.replacedAt)}`} />
              </label>
              <FileIcon format={v.format as never} size="sm" />
              <div className="fh-main">
                <b>Thay lúc {vnTime(v.replacedAt)}</b>
                <small>
                  {v.format} · {size(v.bytes)} · {v.replacedBy ? v.replacedBy.name : 'không rõ người thay'}
                </small>
              </div>
              <a className="btn btn-ghost btn-sm" href={v.fileUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="ic ic-sm" /> Mở
              </a>
              <button type="button" className="btn btn-ghost btn-sm fh-del" disabled={del.isPending} onClick={() => ask([v.id])}>
                <Trash2 className="ic ic-sm" /> Xóa vĩnh viễn
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </Modal>
  );
}

/** "Tìm tệp cũ": files in storage nothing points at. The admin attaches each to a document's history or deletes it. */
export function OrphanScanButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
        <SearchX className="ic" /> Tìm tệp cũ
      </button>
      {open && <OrphanScan onClose={() => setOpen(false)} />}
    </>
  );
}

function OrphanScan({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const scan = useQuery({ queryKey: ['admin', 'orphans'], queryFn: async () => (await http.get<OrphanScanDto>('/admin/storage/orphans')).data, retry: false, gcTime: 0 });
  const attach = useMutation({
    mutationFn: async (v: { f: OrphanFileDto; documentId: string }) =>
      (await http.post('/admin/storage/orphans/attach', { publicId: v.f.publicId, store: v.f.store, documentId: v.documentId }, { headers: { 'Idempotency-Key': key() } })).data,
    onSuccess: (_r, v) => {
      setDone((s) => new Set(s).add(v.f.publicId));
      toast.success('Đã thêm vào lịch sử tệp');
    },
    onError: (e) => toast.error('Không thêm được', toApiError(e).message),
  });
  const remove = (files: OrphanFileDto[]) =>
    setConfirm({
      title: files.length > 1 ? `Xoá vĩnh viễn ${files.length} tệp?` : 'Xoá vĩnh viễn tệp này?',
      body: 'Tệp bị xoá khỏi kho và không khôi phục được. Kaned kiểm tra lại một lần nữa trước khi xoá.',
      confirmLabel: 'Xoá vĩnh viễn',
      run: async () => {
        try {
          const r = (await http.post<FileDeleteResultDto>('/admin/storage/orphans/delete', { files: files.map((f) => ({ publicId: f.publicId, store: f.store })) }, { headers: { 'Idempotency-Key': key() } })).data;
          setDone((s) => new Set([...s, ...r.deleted]));
          if (r.deleted.length) toast.success(`Đã xoá ${r.deleted.length} tệp`);
          if (r.failed.length) toast.error(`${r.failed.length} tệp không xoá được`, r.failed[0]!.reason);
        } catch (e) {
          toast.error('Không xoá được', toApiError(e).message);
          throw e;
        }
      },
    });

  const row = (f: OrphanFileDto) => (
    <li key={f.publicId} className="fh-row">
      <div className="fh-main">
        <b title={f.publicId}>{f.publicId.split('/').pop()}</b>
        <small>
          {f.store === 'video' ? 'Kho video' : f.store === 'cloudinary-raw' ? 'Cloudinary (tệp)' : 'Cloudinary (ảnh)'} · {size(f.bytes)} · tải lên {vnTime(f.createdAt)}
        </small>
        {f.suggestions.length > 0 && (
          <div className="fh-sugg">
            {f.suggestions.map((s) => (
              <button key={s.documentId} type="button" className="btn btn-secondary btn-sm" disabled={attach.isPending} onClick={() => attach.mutate({ f, documentId: s.documentId })}>
                <Link2 className="ic ic-sm" /> Thêm vào lịch sử “{s.title}”
              </button>
            ))}
          </div>
        )}
      </div>
      <a className="btn btn-ghost btn-sm" href={f.url} target="_blank" rel="noopener noreferrer">
        <ExternalLink className="ic ic-sm" /> Mở
      </a>
      <button type="button" className="btn btn-ghost btn-sm fh-del" onClick={() => remove([f])}>
        <Trash2 className="ic ic-sm" /> Xoá
      </button>
    </li>
  );
  const matched = scan.data?.matched.filter((f) => !done.has(f.publicId)) ?? [];
  const unmatched = scan.data?.unmatched.filter((f) => !done.has(f.publicId)) ?? [];

  return (
    <Modal open onClose={onClose} size="xl" title="Tìm tệp cũ" description="Tệp trong kho mà không bản ghi nào trỏ tới (bỏ qua tệp mới hơn 24 giờ). Không có gì tự động: bạn chọn thêm vào lịch sử hoặc xoá.">
      {scan.isLoading ? (
        <p className="fh-loading">
          <Loader2 className="ic ic-sm spin" /> Đang quét kho lưu trữ…
        </p>
      ) : scan.isError ? (
        <ErrorState title="Không quét được" description={toApiError(scan.error).message} onRetry={() => void scan.refetch()} />
      ) : scan.data && !matched.length && !unmatched.length ? (
        <EmptyState compact title="Không có tệp thừa" description={`Đã kiểm tra ${scan.data.totalFiles} tệp trong kho.`} />
      ) : (
        <>
          {matched.length > 0 && (
            <section>
              <h3 className="fh-h">Có thể thuộc về tài liệu ({matched.length})</h3>
              <ul className="fh-list">{matched.map(row)}</ul>
            </section>
          )}
          {unmatched.length > 0 && (
            <section>
              <h3 className="fh-h">
                Không đoán được ({unmatched.length})
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(unmatched)}>
                  Xoá tất cả
                </button>
              </h3>
              <ul className="fh-list">{unmatched.map(row)}</ul>
            </section>
          )}
        </>
      )}
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </Modal>
  );
}
