import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, HardDrive, RefreshCw, Trash2 } from 'lucide-react';
import { canKeepOffline, type DocumentDetailDto } from '@kaned/shared';
import { Dropdown, MenuButton, MenuLink, MenuSeparator } from '@/components/ui/Dropdown';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/cn';
import { fmtBytes, fmtRelative } from '@/lib/format';
import { useOnline } from '@/lib/online';
import { useToast } from '@/providers/ToastProvider';
import { deckRecord, saveDeck } from './decks';
import { offline, useOffline } from './offline';
import { TIMETABLE, saveTimetable } from './timetable';
import { UnlockForm } from './Unlock';
import { problem } from './wording';
import './offline.css';

type Look = 'idle' | 'busy' | 'saved' | 'changed' | 'bad';
const ORDER: Look[] = ['idle', 'busy', 'saved', 'changed', 'bad'];
const LABEL: Record<Exclude<Look, 'busy'>, string> = { idle: 'Lưu ngoại tuyến', saved: 'Đã lưu ngoại tuyến', changed: 'Có bản mới', bad: 'Bản lưu bị hỏng' };
/** A small deck is saved in a blink; the change is shown long enough to be seen. */
const SHOW_MS = 700;

/** One mark for every state: an arrow in a ring, the ring filling up, a disc with a tick. */
function KeepMark({ share }: { share: number }) {
  return (
    <svg className="ofl-mark" viewBox="0 0 24 24" aria-hidden>
      <circle className="halo" cx="12" cy="12" r="10" />
      <circle className="track" cx="12" cy="12" r="10" />
      <circle className="arc" cx="12" cy="12" r="10" pathLength={1} style={{ strokeDashoffset: 1 - share }} />
      <circle className="disc" cx="12" cy="12" r="11" />
      <path className="arrow" d="M12 7v9.2M8.2 12.6l3.8 3.8 3.8-3.8" />
      <path className="tick" pathLength={1} d="M7.4 12.5l3.1 3.1 6.1-6.6" />
      <path className="bang" d="M12 7.2v5.8M12 16.6v.1" />
      <circle className="dot" cx="19.6" cy="4.4" r="4" />
    </svg>
  );
}

interface KeepProps {
  id: string;
  save: () => Promise<void>;
  /** What saving this means, said once it is done. */
  done: string;
  /** Where the kept copy opens, when that is another page. */
  to?: string;
  /** In a row of small buttons instead of the full width of a panel. */
  small?: boolean;
}

/**
 * One button for the whole life of an offline copy. It saves; while saving its ring fills; then it opens a menu with
 * what can be done with the copy, so nothing that deletes sits next to where people tap.
 */
function Keep({ id, save, done, to, small }: KeepProps) {
  const { supported, phase, files, jobs, bad, remote } = useOffline();
  const online = useOnline();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  /** Started from this button: only then does the change of state move. */
  const [live, setLive] = useState(false);
  const [holding, setHolding] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);
  if (!supported) return null;

  const file = files.find((f) => f.id === id);
  const job = jobs[id];
  const busy = holding || job?.kind === 'save' || job?.kind === 'repair';
  const look: Look = busy ? 'busy' : !file ? 'idle' : bad[id] ? 'bad' : remote[id] === 'changed' ? 'changed' : 'saved';
  const share = job?.share ?? (file ? 1 : 0);
  const at = ORDER.indexOf(look);

  const run = async () => {
    setLive(true);
    setHolding(true);
    try {
      await Promise.all([save(), new Promise((r) => setTimeout(r, SHOW_MS))]);
      toast.success('Đã lưu ngoại tuyến', done);
    } catch (e) {
      toast.error('Chưa lưu được', problem(e));
    } finally {
      if (mounted.current) setHolding(false);
    }
  };
  const remove = () =>
    void offline.remove(id).then(
      () => toast.toast({ tone: 'info', title: 'Đã xoá khỏi máy', action: { label: 'Lưu lại', onClick: () => void run() } }),
      (e) => toast.error('Chưa xoá được', problem(e)),
    );

  const text = (l: Look) => (l === 'busy' ? (share > 0.01 && share < 1 ? `Đang lưu ${Math.round(share * 100)}%` : 'Đang lưu…') : LABEL[l]);
  return (
    <div className={cn('ofl-keep', small ? 'is-small' : 'is-block')}>
      <Dropdown
        portal
        width={272}
        className="ofl-menu"
        trigger={(menu) => (
          <button
            type="button"
            className={cn('btn btn-secondary ofl-btn', small ? 'btn-sm' : 'btn-block', live && 'is-live', phase === 'loading' && 'is-unknown')}
            data-look={look}
            disabled={phase === 'loading' || phase === 'damaged'}
            title={phase === 'damaged' ? 'Kho ngoại tuyến bị hỏng. Vào Học ngoại tuyến để tạo lại.' : undefined}
            aria-label={text(look)}
            aria-busy={busy || undefined}
            {...(file && !busy ? menu : {})}
            onClick={busy ? undefined : file ? menu.onClick : phase === 'locked' ? () => setAsking(true) : () => void run()}
          >
            <KeepMark share={share} />
            {/* All labels share one cell, so the button keeps its width while they change places. */}
            <span className="ofl-labels" aria-hidden>
              {ORDER.map((l, i) => (
                <span key={l} className={i === at ? 'is-on' : i < at ? 'is-past' : undefined}>
                  {text(l)}
                </span>
              ))}
            </span>
            <ChevronDown className="ic ic-sm ofl-more" aria-hidden />
          </button>
        )}
      >
        {file && (
          <>
            <div className="ofl-menu-head" data-look={look}>
              <KeepMark share={1} />
              <div>
                <b>{look === 'bad' ? 'Dữ liệu trên máy bị hỏng' : look === 'changed' ? 'Trên Kaned đã có bản mới' : 'Sử dụng ngoại tuyến'}</b>
                <span>
                  {file.info ?? fmtBytes(file.bytes)} · lưu {fmtRelative(new Date(file.savedAt).toISOString())}
                </span>
              </div>
            </div>
            {to && look !== 'bad' && (
              <MenuLink to={to} icon={<BookOpen className="ic ic-sm" />}>
                Đọc bản đã lưu
              </MenuLink>
            )}
            {online && (file.kind || look !== 'saved') && (
              <MenuButton icon={<RefreshCw className="ic ic-sm" />} onClick={() => void run()}>
                {look === 'bad' ? 'Tải lại' : 'Cập nhật ngay'}
              </MenuButton>
            )}
            <MenuLink to="/app/offline" icon={<HardDrive className="ic ic-sm" />}>
              Mọi thứ đã lưu
            </MenuLink>
            <MenuSeparator />
            <MenuButton danger icon={<Trash2 className="ic ic-sm" />} onClick={remove}>
              Xoá khỏi máy
            </MenuButton>
          </>
        )}
      </Dropdown>
      <span className="sr-only" role="status">
        {live ? (busy ? 'Đang lưu ngoại tuyến' : text(look)) : ''}
      </span>
      <Modal open={asking} onClose={() => setAsking(false)} title="Mở khoá để lưu" size="sm">
        <UnlockForm
          onOpen={async (pass) => {
            await offline.unlock(pass);
            setAsking(false);
            if (!offline.get().files.some((f) => f.id === id)) await run();
          }}
        />
      </Modal>
    </div>
  );
}

/** On a document's page, where its file may be downloaded. */
export function OfflineButton({ doc }: { doc: DocumentDetailDto }) {
  if (!canKeepOffline(doc.format) || !(doc.access?.canDownload ?? true)) return null;
  return <Keep id={doc.id} save={() => offline.save(doc)} done="Tệp đã được mã hoá và kiểm tra đủ." to={`/app/offline/${doc.id}`} />;
}

export const KeepDeck = ({ id }: { id: string }) => <Keep id={deckRecord(id)} save={() => saveDeck(id)} done="Luyện được khi không có mạng. Tiến độ tự đồng bộ khi có mạng lại." small />;

export const KeepTimetable = () => <Keep id={TIMETABLE} save={saveTimetable} done="Lịch học, lịch thi và nhiệm vụ tự cập nhật mỗi khi bạn mở Kaned có mạng." small />;
