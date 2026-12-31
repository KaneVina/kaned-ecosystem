import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDownToLine, ArrowDown, ArrowUp, Captions, CornerDownRight, Eye, FolderArchive, Plus, Repeat2, Share2, ShieldCheck, Trash2, TriangleAlert, X } from 'lucide-react';
import { PageHead } from '@/components/ui/Panel';
import { Toggle } from '@/components/ui/Toggle';
import { toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { isExpired } from '@/lib/toolStore';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { useRefreshTranscripts } from '../transcript/api';
import { keepTranscript, targetLabel } from '../transcript/files';
import { saveBlob } from '../tools/DropZone';
import { sendFiles, useSentFiles } from '../tools/handoff';
import { CropDialog } from './CropDialog';
import { DragRing } from './DragRing';
import { ACCEPT, change, DEFAULTS, extOf, FAMILIES, fmtSize, targetsFor, type Family, type Target } from './formats';
import { KeptList } from './KeptList';
import { FAMILY_HUE, FAMILY_ICON, hueOf } from './look';
import { Ring } from './Ring';
import { RingPanel } from './RingPanel';
import { openShelf, sweepShelf } from './shelf';
import { canShare, openFile, VIEW } from './view';
import { useConvert, type Converter, type Item, type Result } from './useConvert';
import '../tools/tools.css';
import './convert.css';

const HERE = '/app/tools/convert';
const SavedList = lazy(() => import('../transcript/SavedList'));

/** What each kind of file is, for the first screen; pointing at a line turns the ring to it. */
const SHOW: { family: Family; from: string }[] = [
  { family: 'image', from: 'JPG, PNG, HEIC, WEBP, SVG, TIFF' },
  { family: 'pdf', from: 'Mọi tệp không có mật khẩu' },
  { family: 'word', from: 'DOCX' },
  { family: 'sheet', from: 'XLSX, ODS, CSV, JSON' },
  { family: 'slide', from: 'PPTX' },
  { family: 'text', from: 'TXT, Markdown, HTML' },
  { family: 'video', from: 'MP4, MOV, MKV, WEBM' },
  { family: 'audio', from: 'MP3, M4A, WAV, FLAC, OGG' },
];

/** Photos other tools cannot open (HEIC, TIFF, SVG) go to them as JPG. */
async function ready(work: Item[]): Promise<File[]> {
  const out: File[] = [];
  for (const { file } of work) {
    if (!/\.(hei[cf]|tiff?|svg)$/i.test(file.name)) {
      out.push(file);
      continue;
    }
    const made = await import('./engine/image').then((m) => m.toPicture(file, 'jpg', { ...DEFAULTS, quality: 95 }, { progress: () => undefined, signal: new AbortController().signal })).catch(() => []);
    out.push(...made.map((x) => new File([x.blob], x.name, { type: x.blob.type })));
  }
  return out;
}

/** "Đổi định dạng tệp": files in, a ring of formats, files out. Everything happens in this tab. */
export function ConvertPage() {
  const c = useConvert();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [crop, setCrop] = useState<Item[] | null>(null);
  const [show, setShow] = useState<Family>('image');
  const choose = () => input.current?.click();

  const start = useCallback(
    (family: Family, t: Target, work: Item[]) => {
      if (t.goes) {
        void ready(work).then((files) => {
          sendFiles(t.goes!, files);
          navigate(t.goes!);
        });
      } else if (t.id === 'crop') setCrop(work);
      else void c.run(family, t, work, c.optionsFor(family, t.id));
    },
    [c, navigate],
  );

  const { user } = useAuth();
  const owner = user?.id ?? '';
  useEffect(() => openShelf(owner), [owner]);
  // Results still on the desk have their 3 days too, however long the tab stays open.
  const now = useRef(c);
  now.current = c;
  useEffect(() => {
    const tidy = () => {
      for (const i of now.current.items) for (const r of i.results) if (isExpired(r.madeAt)) now.current.forget(i.id, r.id);
      void sweepShelf();
    };
    tidy();
    const t = window.setInterval(tidy, 60_000);
    return () => window.clearInterval(t);
  }, []);
  const onDesk = useMemo(() => new Set(c.items.flatMap((i) => i.results.map((r) => r.id))), [c.items]);

  const take = useCallback((files: File[]) => void c.add(files), [c]);
  useSentFiles(HERE, take);

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (!files.length) return;
      e.preventDefault();
      c.add(files);
    };
    addEventListener('paste', paste);
    return () => removeEventListener('paste', paste);
  }, [c]);

  const dropped = (files: File[], t: Target | null, family: Family | null) => {
    const made = c.add(files);
    if (!t || !family) return;
    const work = made.filter((i) => i.family === family);
    const real = targetsFor(family, work.map((i) => i.file.name), c.can).find((x) => x.id === t.id);
    if (!work.length || !real) return;
    c.pick(family, real);
    if (!real.asks) start(family, real, work);
  };

  const some = c.items.length > 0;
  return (
    <div className="container bt-page cv-page">
      <PageHead crumbs={[{ label: 'Công cụ' }, { label: 'Đổi định dạng tệp' }]} title="Đổi định dạng tệp" description={
          <>
            <span className="cv-mouse">Kéo tệp vào trang, vòng tròn mở ra ngay tại con trỏ, thả vào định dạng bạn cần.</span>
            <span className="cv-touch">Chọn tệp, chạm vào định dạng trên vòng tròn, rồi tải về.</span>
          </>
        } />
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label="Chọn tệp"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) c.add(files);
        }}
      />

      {some ? (
        <div className="cvx">
          <Files c={c} onAdd={choose} onSend={(to, files) => (sendFiles(to, files), navigate(to))} />
          <RingPanel c={c} onStart={(t) => c.family && start(c.family, t, c.group)} />
        </div>
      ) : (
        <section className="cvs" aria-label="Thêm tệp">
          <div className="cvs-text">
            <h2>Đổi được gì?</h2>
            <ul>
              {SHOW.map(({ family, from }) => {
                const Icon = FAMILY_ICON[family];
                return (
                  <li key={family}>
                    <button type="button" className={cn(show === family && 'is-on')} style={{ '--hue': FAMILY_HUE[family] } as React.CSSProperties} aria-pressed={show === family} onPointerEnter={(e) => e.pointerType === 'mouse' && setShow(family)} onFocus={() => setShow(family)} onClick={() => setShow(family)}>
                      <Icon className="ic" strokeWidth={1.9} aria-hidden />
                      <b>{FAMILIES[family].label}</b>
                      <span>{from}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="cvs-safe">
              <ShieldCheck className="ic" aria-hidden />
              Tệp được xử lý ngay trên máy bạn, không gửi lên máy chủ nào. Kết quả nằm trên máy này 3 ngày rồi tự xoá hẳn.
            </p>
          </div>
          <div className="cvs-ring">
            <Ring targets={targetsFor(show, ['', ''], c.can).filter((t) => t.face === 0)} picked={null} label={`${FAMILIES[show].label} đổi thành`}>
              <button type="button" className="cvm is-go is-pick" onClick={choose}>
                <Plus className="cvm-plus" strokeWidth={2.4} aria-hidden />
                <b>Chọn tệp</b>
              </button>
            </Ring>
            <p className="cvp-hint">
              {FAMILIES[show].label} đổi được sang {targetsFor(show, ['', ''], c.can).filter((t) => t.face === 0).length} định dạng
            </p>
          </div>
        </section>
      )}
      {c.notes.length > 0 && !some && <Notes c={c} />}

      <KeptList
        hide={onDesk}
        busy={Boolean(c.job)}
        onAgain={(f) => {
          c.add([f]);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
      <Suspense fallback={null}>
        <SavedList />
      </Suspense>

      <DragRing can={c.can} onDrop={dropped} off={Boolean(c.job) || Boolean(crop)} />
      {crop && (
        <CropDialog
          items={crop}
          onClose={() => setCrop(null)}
          onDone={(frames) => {
            const t = c.targets.find((x) => x.id === 'crop');
            setCrop(null);
            if (t) void c.run('image', t, crop, c.optionsFor('image', 'crop'), frames);
          }}
        />
      )}
    </div>
  );
}

function Notes({ c }: { c: Converter }) {
  return (
    <div className="bt-errors cvf-notes" role="alert">
      <div>
        {c.notes.map((n) => (
          <p key={n}>{n}</p>
        ))}
      </div>
      <button type="button" className="icon-btn" aria-label="Đóng" onClick={() => c.setNotes([])}>
        <X className="ic ic-sm" />
      </button>
    </div>
  );
}

const FEW = 4;

/** The files of the chosen kind, each with what it became. */
function Files({ c, onAdd, onSend }: { c: Converter; onAdd: () => void; onSend: (to: string, files: File[]) => void }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const made = c.group.flatMap((i) => i.results);
  const order = Boolean(c.target?.together && c.target.id !== 'zip' && c.group.length > 1);
  const long = c.group.length > FEW + 1;
  const list = long && !all ? c.group.slice(0, FEW) : c.group;
  return (
    <section className="cvf" aria-label="Tệp của bạn">
      <header className="cvf-head">
        {c.families.length > 1 ? (
          <div className="cvf-tabs" role="tablist" aria-label="Loại tệp">
            {c.families.map((f) => {
              const Icon = FAMILY_ICON[f];
              const n = c.items.filter((i) => i.family === f).length;
              return (
                <button key={f} type="button" role="tab" aria-selected={c.family === f} disabled={Boolean(c.job)} style={{ '--hue': FAMILY_HUE[f] } as React.CSSProperties} onClick={() => c.setTab(f)}>
                  <Icon className="ic ic-sm" aria-hidden />
                  {FAMILIES[f].label}
                  <i>{n}</i>
                </button>
              );
            })}
          </div>
        ) : (
          <h2>
            {c.group.length} {c.family && FAMILIES[c.family].one}
            <small>{fmtSize(c.group.reduce((a, i) => a + i.file.size, 0))}</small>
          </h2>
        )}
        <span className="spacer" />
        <button type="button" className="btn btn-secondary btn-sm" onClick={onAdd} disabled={Boolean(c.job)}>
          <Plus className="ic ic-sm" /> Thêm tệp
        </button>
        <button type="button" className="icon-btn is-danger" aria-label="Xoá hết tệp trong danh sách" title="Xoá hết" disabled={Boolean(c.job)} onClick={() => c.remove(c.group.map((i) => i.id))}>
          <Trash2 className="ic" />
        </button>
      </header>
      {c.notes.length > 0 && <Notes c={c} />}
      <ul className="cvf-list">
        {list.map((i) => {
          const at = c.items.indexOf(i);
          const k = c.group.indexOf(i);
          return (
            <Row
              key={i.id}
              i={i}
              busy={Boolean(c.job)}
              open={open === i.id || i.results.length <= 3}
              onOpen={() => setOpen(open === i.id ? null : i.id)}
              onRemove={() => c.remove([i.id])}
              onForget={(r) => c.forget(i.id, r)}
              onAgain={(r) => c.add([new File([r.blob], r.name, { type: r.blob.type })])}
              onSend={onSend}
              onUp={order && k > 0 ? () => c.move(at, c.items.indexOf(c.group[k - 1]!)) : undefined}
              onDown={order && k < c.group.length - 1 ? () => c.move(at, c.items.indexOf(c.group[k + 1]!)) : undefined}
              place={order ? k + 1 : undefined}
            />
          );
        })}
      </ul>
      {long && (
        <button type="button" className="cvf-more" onClick={() => setAll((v) => !v)}>
          {all ? 'Thu gọn' : `Xem cả ${c.group.length} tệp`}
        </button>
      )}
      {!made.length && <p className="cvf-tip">Kéo thêm tệp vào bất cứ đâu trên trang, hoặc dán bằng Ctrl+V.</p>}
      {made.length > 0 && (
        <footer className="cvf-foot">
          <div className="cvf-auto">
            <Toggle on={c.autoSave} onChange={c.setAutoSave} label="Tự tải về khi đổi xong" />
            <span>Tự tải về khi xong</span>
          </div>
          <span className="spacer" />
          <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(c.job)} onClick={() => void c.save(made)}>
            {made.length > 1 ? <FolderArchive className="ic ic-sm" /> : <ArrowDownToLine className="ic ic-sm" />}
            {made.length > 1 ? `Tải cả ${made.length} tệp (.zip)` : 'Tải về'}
          </button>
          <p>Kết quả được giữ trên máy này 3 ngày rồi tự xoá hẳn.</p>
        </footer>
      )}
    </section>
  );
}

/** A sheet of paper with the file's extension on it, or the photo itself. */
function Sheet({ name, url, hue }: { name: string; url?: string; hue: string }) {
  const [bad, setBad] = useState(false);
  const ext = extOf(name).toUpperCase() || 'TỆP';
  return (
    <span className="cvi" style={{ '--hue': hue } as React.CSSProperties} aria-hidden>
      {url && !bad ? <img src={url} alt="" loading="lazy" onError={() => setBad(true)} /> : <span className="cvi-page" />}
      <em className={cn(ext.length > 4 && 'is-long')}>{ext}</em>
    </span>
  );
}

interface RowProps {
  i: Item;
  busy: boolean;
  open: boolean;
  place?: number;
  onOpen: () => void;
  onRemove: () => void;
  onForget: (id: string) => void;
  onAgain: (r: Result) => void;
  onSend: (to: string, files: File[]) => void;
  onUp?: () => void;
  onDown?: () => void;
}
function Row({ i, busy, open, place, onOpen, onRemove, onForget, onAgain, onSend, onUp, onDown }: RowProps) {
  const [sending, setSending] = useState(false);
  const shown = open ? i.results : [];
  const sum = i.results.reduce((a, r) => a + r.blob.size, 0);
  const talk = [...i.results].reverse().find((r) => r.talk)?.talk;
  return (
    <li className={cn('cvf-row', `is-${i.state}`)}>
      <div className="cvf-main">
        {place && <span className="cvf-n">{place}</span>}
        <Sheet name={i.file.name} url={i.url} hue={FAMILY_HUE[i.family]} />
        <div className="cvf-name">
          <b title={i.file.name}>{i.file.name}</b>
          <span>{i.state === 'busy' ? 'Đang đổi…' : fmtSize(i.file.size)}</span>
        </div>
        {(onUp || onDown) && (
          <span className="cvf-order">
            <button type="button" className="icon-btn" aria-label={`Đưa “${i.file.name}” lên trước`} disabled={!onUp || busy} onClick={onUp}>
              <ArrowUp className="ic ic-sm" />
            </button>
            <button type="button" className="icon-btn" aria-label={`Đưa “${i.file.name}” ra sau`} disabled={!onDown || busy} onClick={onDown}>
              <ArrowDown className="ic ic-sm" />
            </button>
          </span>
        )}
        <button type="button" className="icon-btn" aria-label={`Bỏ “${i.file.name}” khỏi danh sách`} disabled={busy} onClick={onRemove}>
          <X className="ic ic-sm" />
        </button>
      </div>
      {i.state === 'busy' && (
        <span className="cvf-bar" role="progressbar" aria-valuenow={Math.round(i.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ transform: `scaleX(${i.progress})` }} />
        </span>
      )}
      {i.error && (
        <p className="cvf-bad" role="alert">
          <TriangleAlert className="ic ic-sm" aria-hidden />
          <span>
            {i.error.text}{' '}
            {i.error.goes && (
              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  const { to, files } = i.error!.goes!;
                  setSending(true);
                  void (files ? files() : Promise.resolve([i.file])).then((f) => onSend(to, f)).finally(() => setSending(false));
                }}
              >
                {sending ? 'Đang chuẩn bị…' : i.error.goes.label}
              </button>
            )}
          </span>
        </p>
      )}
      {i.results.length > 3 && (
        <button type="button" className="cvf-many" aria-expanded={open} onClick={onOpen}>
          <CornerDownRight className="ic ic-sm" aria-hidden />
          {i.results.length} tệp, {fmtSize(sum)}
          <em>{open ? 'Thu gọn' : 'Xem từng tệp'}</em>
        </button>
      )}
      {shown.length > 0 && (
        <ul className="cvf-out">
          {shown.map((r) => (
            <Made key={r.id} r={r} weigh={WEIGH.test(`${i.family}:${r.to}`)} onForget={() => onForget(r.id)} onAgain={() => onAgain(r)} busy={busy} />
          ))}
        </ul>
      )}
      {talk && !busy && <Talk talk={talk} />}
    </li>
  );
}

/** Words that were heard can be opened next to their video, to be corrected line by line or translated. */
function Talk({ talk }: { talk: NonNullable<Result['talk']> }) {
  const navigate = useNavigate();
  const toast = useToast();
  const refresh = useRefreshTranscripts();
  const [opening, setOpening] = useState(false);
  const open = async () => {
    setOpening(true);
    try {
      const id = await keepTranscript(talk.file, talk.lang, talk.heard);
      refresh();
      navigate(`${HERE}/transcript?id=${id}`);
    } catch (e) {
      toast.error('Chưa mở được bản lời thoại', toApiError(e).message);
      setOpening(false);
    }
  };
  return (
    <div className="cvf-talk">
      <Captions className="ic" aria-hidden />
      <p>
        Nghe lại, sửa từng câu hoặc dịch sang {targetLabel(talk.lang)}
        <small>Phần chữ được lưu trên Kaned 3 ngày rồi tự xoá, tệp gốc vẫn ở máy bạn.</small>
      </p>
      <button type="button" className="btn btn-secondary btn-sm" disabled={opening} onClick={() => void open()}>
        {opening ? 'Đang mở…' : 'Mở để sửa'}
      </button>
    </div>
  );
}

/** Results whose size is worth comparing with the original: the same thing, saved another way. */
const WEIGH = /^(\w+:shrink|image:(jpg|webp|resize)|video:(mp4|webm)|audio:(mp3|m4a|ogg))$/;

function Made({ r, weigh, busy, onForget, onAgain }: { r: Result; weigh: boolean; busy: boolean; onForget: () => void; onAgain: () => void }) {
  const diff = weigh ? change(r.was, r.blob.size) : null;
  const ext = extOf(r.name);
  const file = new File([r.blob], r.name, { type: r.blob.type });
  return (
    <li>
      <CornerDownRight className="ic ic-sm cvf-turn" aria-hidden />
      <span className="cvf-ext" style={{ '--hue': hueOf(ext) } as React.CSSProperties}>
        {ext.toUpperCase()}
      </span>
      <b title={r.name}>{r.name}</b>
      <span className="cvf-size">
        {fmtSize(r.blob.size)}
        {diff !== null && diff < 0 && <em>nhẹ hơn {-diff}%</em>}
        {r.to === 'shrink' && diff === null && <em className="is-same">đã gọn sẵn</em>}
      </span>
      <span className="cvf-acts">
        {VIEW.test(ext) && (
          <button type="button" className="icon-btn" aria-label={`Xem “${r.name}”`} title="Xem" onClick={() => openFile(r.blob)}>
            <Eye className="ic ic-sm" />
          </button>
        )}
        {canShare(file) && (
          <button type="button" className="icon-btn" aria-label={`Chia sẻ “${r.name}”`} title="Chia sẻ" onClick={() => void navigator.share({ files: [file] }).catch(() => undefined)}>
            <Share2 className="ic ic-sm" />
          </button>
        )}
        <button type="button" className="icon-btn cvf-again" aria-label={`Đổi tiếp “${r.name}”`} title="Đổi tiếp tệp này" disabled={busy} onClick={onAgain}>
          <Repeat2 className="ic ic-sm" />
        </button>
        <button type="button" className="icon-btn cvf-x" aria-label={`Xoá hẳn “${r.name}”`} title="Xoá hẳn kết quả" disabled={busy} onClick={onForget}>
          <X className="ic ic-sm" />
        </button>
        <button type="button" className="btn btn-soft btn-sm" onClick={() => saveBlob(r.blob, r.name)}>
          <ArrowDownToLine className="ic ic-sm" /> <span>Tải về</span>
        </button>
      </span>
    </li>
  );
}

export default ConvertPage;
