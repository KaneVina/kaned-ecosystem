import { useState } from 'react';
import { ArrowDownToLine, Eye, FolderArchive, Repeat2, Share2, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/providers/ToastProvider';
import { keepLeft } from '@/lib/toolStore';
import { fmtDateTime } from '@/lib/format';
import { saveBlob } from '../tools/DropZone';
import { extOf, fmtSize } from './formats';
import { hueOf } from './look';
import { discard, takeDown, useShelf, type Kept } from './shelf';
import { canShare, openFile, VIEW } from './view';

const FEW = 6;

/**
 * Files made in the last 3 days, on this machine. Those still on the desk are left out: they are shown there, next
 * to what they were made from.
 */
export function KeptList({ hide, busy, onAgain }: { hide: Set<string>; busy: boolean; onAgain: (f: File) => void }) {
  const all = useShelf();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [asking, setAsking] = useState<Kept[] | null>(null);
  /** What the dialog says while it fades out. */
  const [asked, setAsked] = useState<Kept[]>([]);
  const items = all.filter((k) => !hide.has(k.id));
  if (!items.length) return null;

  const shown = open ? items : items.slice(0, FEW);
  const size = items.reduce((n, k) => n + k.size, 0);
  const ask = (l: Kept[]) => (setAsked(l), setAsking(l));
  const remove = () => {
    const l = asking ?? [];
    setAsking(null);
    discard(l.map((k) => k.id)).then(
      () => toast.success('Đã xoá hẳn khỏi máy', l.length > 1 ? `${l.length} tệp` : l[0]?.name),
      () => toast.error('Chưa xoá được', 'Tải lại trang rồi thử lại.'),
    );
  };
  /** Does something with the file itself, unless the browser has dropped it meanwhile. */
  const withFile = async (k: Kept, then: (f: File) => void) => {
    const f = await takeDown(k);
    if (f) return then(f);
    toast.error('Tệp này không còn trên máy', 'Trình duyệt đã dọn nó để lấy chỗ trống. Hãy đổi lại từ tệp gốc.');
    await discard([k.id]).catch(() => undefined);
  };
  const saveAll = async () => {
    setWorking(true);
    try {
      const files = (await Promise.all(items.map(takeDown))).filter((f): f is File => Boolean(f));
      const { pack } = await import('./engine/run');
      saveBlob(await pack(files.map((f) => ({ name: f.name, blob: f }))), `kaned-${files.length}-tep.zip`);
    } catch {
      toast.error('Không gom được các tệp', 'Hãy tải từng tệp.');
    } finally {
      setWorking(false);
    }
  };

  return (
    <section className="cvk" aria-labelledby="cvk-h">
      <header>
        <div>
          <h2 id="cvk-h" className="t-h4">
            Tệp đã đổi <span className="bt-count">{items.length}</span>
          </h2>
          <p>Chỉ nằm trên máy này, {fmtSize(size)}. Mỗi tệp tự xoá hẳn sau 3 ngày.</p>
        </div>
        {items.length > 1 && (
          <span className="cvk-all">
            <button type="button" className="btn btn-secondary btn-sm" disabled={working} onClick={() => void saveAll()}>
              <FolderArchive className="ic ic-sm" /> {working ? 'Đang gom…' : 'Tải tất cả (.zip)'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm is-danger" onClick={() => ask(items)}>
              <Trash2 className="ic ic-sm" /> Xoá tất cả
            </button>
          </span>
        )}
      </header>
      <ul>
        {shown.map((k) => {
          const ext = extOf(k.name);
          return (
            <li key={k.id}>
              <span className="cvf-ext" style={{ '--hue': hueOf(ext) } as React.CSSProperties}>
                {ext.toUpperCase() || 'TỆP'}
              </span>
              <span className="cvk-name">
                <b title={k.name}>{k.name}</b>
                <small title={fmtDateTime(new Date(k.madeAt).toISOString())}>
                  {fmtSize(k.size)}
                  {k.from !== k.name && <>, từ {k.from}</>}
                </small>
              </span>
              <span className="badge badge-amber num cvk-left">Tự xoá, {keepLeft(k.madeAt)}</span>
              <span className="cvf-acts">
                {VIEW.test(ext) && (
                  <button type="button" className="icon-btn" aria-label={`Xem “${k.name}”`} title="Xem" onClick={() => void withFile(k, openFile)}>
                    <Eye className="ic ic-sm" />
                  </button>
                )}
                {canShare(new File([], k.name, { type: k.type })) && (
                  <button type="button" className="icon-btn" aria-label={`Chia sẻ “${k.name}”`} title="Chia sẻ" onClick={() => void withFile(k, (f) => void navigator.share({ files: [f] }).catch(() => undefined))}>
                    <Share2 className="ic ic-sm" />
                  </button>
                )}
                <button type="button" className="icon-btn cvf-again" aria-label={`Đổi tiếp “${k.name}”`} title="Đổi tiếp tệp này" disabled={busy} onClick={() => void withFile(k, onAgain)}>
                  <Repeat2 className="ic ic-sm" />
                </button>
                <button type="button" className="icon-btn is-danger" aria-label={`Xoá hẳn “${k.name}”`} title="Xoá hẳn" onClick={() => ask([k])}>
                  <Trash2 className="ic ic-sm" />
                </button>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => void withFile(k, (f) => saveBlob(f, k.name))}>
                  <ArrowDownToLine className="ic ic-sm" /> <span>Tải về</span>
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {items.length > FEW && (
        <button type="button" className="cvf-more" onClick={() => setOpen((v) => !v)}>
          {open ? 'Thu gọn' : `Xem cả ${items.length} tệp`}
        </button>
      )}
      <Modal
        open={Boolean(asking)}
        onClose={() => setAsking(null)}
        size="sm"
        title={asked.length > 1 ? `Xoá hẳn ${asked.length} tệp đã đổi?` : 'Xoá hẳn tệp này?'}
        description={`${asked.length > 1 ? 'Các tệp này' : `“${asked[0]?.name ?? ''}”`} sẽ bị xoá khỏi máy ngay và không lấy lại được. Tệp gốc và bản bạn đã tải về không bị ảnh hưởng.`}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setAsking(null)}>
              Giữ lại
            </button>
            <button type="button" className="btn btn-danger" onClick={remove}>
              <Trash2 className="ic ic-sm" /> Xoá hẳn
            </button>
          </>
        }
      />
    </section>
  );
}
