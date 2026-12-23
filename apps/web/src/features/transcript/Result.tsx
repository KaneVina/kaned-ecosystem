import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Copy, Download, Hourglass, Languages, Loader2, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { TRANSCRIPT_LANG_LABELS, clockOf, transcriptFileName, transcriptParagraphs, transcriptTarget, transcriptText, type TranscriptDto, type TranscriptView } from '@kaned/shared';
import { useToast } from '@/providers/ToastProvider';
import { cn } from '@/lib/cn';
import { toApiError } from '@/lib/api';
import { logTool } from '@/lib/track';
import { saveBlob } from '@/features/tools/DropZone';
import { translateNext } from './api';
import { isSoundOnly } from './Composer';
import { fileOf, targetLabel } from './job';
import { timeLeft, useTimes } from './prefs';

const VIEWS: { id: TranscriptView; label: string }[] = [
  { id: 'both', label: 'Song ngữ' },
  { id: 'source', label: 'Bản gốc' },
  { id: 'translation', label: 'Bản dịch' },
];

export function download(tr: TranscriptDto, format: 'md' | 'txt', times: boolean, view: TranscriptView) {
  saveBlob(new Blob([transcriptText(tr, { format, times, view })], { type: `${format === 'md' ? 'text/markdown' : 'text/plain'};charset=utf-8` }), transcriptFileName(tr.title, format));
  logTool('transcript', `export_${format}`);
}

/** One finished transcript: read it, play it against the file, take it away as .md or .txt. */
export function Result({ tr, onBack, onDelete }: { tr: TranscriptDto; onBack: () => void; onDelete: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [times, setTimes] = useTimes();
  const [chosen, setView] = useState<TranscriptView>('both');
  const some = tr.lines.some((l) => l.v);
  const view: TranscriptView = some ? chosen : 'source';
  const [translating, setTranslating] = useState<number | null>(null);

  const file = fileOf(tr.id);
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const media = useRef<HTMLVideoElement>(null);
  const [now, setNow] = useState(-1);
  const [playable, setPlayable] = useState(true);
  const sound = file ? isSoundOnly(file) : false;

  const shown = useMemo(() => (times ? tr.lines : transcriptParagraphs(tr.lines)), [tr.lines, times]);
  const active = useMemo(() => {
    let at = -1;
    for (let i = 0; i < shown.length && shown[i]!.s <= now + 0.05; i++) at = i;
    return at;
  }, [shown, now]);

  const seek = (s: number) => {
    if (!media.current) return;
    media.current.currentTime = s;
    void media.current.play().catch(() => undefined);
  };

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);
  const translate = async () => {
    setTranslating(0);
    try {
      for (let left = 1; left > 0 && mounted.current; ) {
        const r = await translateNext(tr.id);
        left = r.left;
        qc.setQueryData<TranscriptDto>(['transcripts', 'one', tr.id], (cur) => cur && { ...cur, translated: left === 0, lines: cur.lines.map((l, i) => r.lines[i - r.from] ?? l) });
        if (mounted.current) setTranslating(r.from + r.lines.length);
      }
    } catch (e) {
      toast.error('Chưa dịch xong', toApiError(e).message);
    } finally {
      if (mounted.current) setTranslating(null);
      void qc.invalidateQueries({ queryKey: ['transcripts', 'list'] });
    }
  };

  const copy = () =>
    navigator.clipboard
      .writeText(transcriptText(tr, { format: 'txt', times, view }))
      .then(() => toast.success('Đã sao chép lời thoại'))
      .catch(() => toast.error('Trình duyệt chặn sao chép'));

  return (
    <article className="tr-result">
      <button type="button" className="btn btn-ghost btn-sm tr-back" onClick={onBack}>
        <ArrowLeft className="ic ic-sm" /> Chuyển tệp khác
      </button>
      <div className={cn('tr-layout', url && playable && 'has-media')}>
        {url && playable && (
          <div className="tr-media">
            <video
              ref={media}
              className={sound ? 'is-sound' : undefined}
              src={url}
              controls
              playsInline
              preload="metadata"
              onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
              onError={() => setPlayable(false)}
            />
            <p className="bt-note">Bấm vào mốc thời gian để nghe lại đúng câu đó. Trình phát chỉ có đến khi bạn đóng trang, vì Kaned không lưu tệp.</p>
          </div>
        )}
        <div className="panel tr-doc">
          <header className="tr-doc-head">
            <h2 className="t-h3">{tr.title}</h2>
            <p>
              <span className="badge badge-violet">{TRANSCRIPT_LANG_LABELS[tr.lang]}</span>
              <span className="badge badge-gray num">{clockOf(tr.seconds)}</span>
              <TimeLeft at={tr.expiresAt} />
            </p>
          </header>
          <div className="tr-tools">
            {some && (
              <div className="seg" role="group" aria-label="Phần hiển thị">
                {VIEWS.map((v) => (
                  <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => setView(v.id)}>
                    {v.label}
                  </button>
                ))}
              </div>
            )}
            {!tr.translated && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void translate()} disabled={translating !== null}>
                {translating !== null ? <Loader2 className="ic ic-sm spin" /> : <Languages className="ic ic-sm" />}
                {translating !== null ? `Đang dịch ${translating}/${tr.lines.length}` : some ? 'Dịch tiếp' : `Dịch sang ${targetLabel(tr.lang)}`}
              </button>
            )}
            <label className="tr-times">
              <input type="checkbox" className="switch" checked={times} onChange={(e) => setTimes(e.target.checked)} />
              Mốc thời gian
            </label>
            <div className="tr-acts">
              <button type="button" className="icon-btn" onClick={() => void copy()} aria-label="Sao chép lời thoại" title="Sao chép">
                <Copy className="ic ic-sm" />
              </button>
              <button type="button" className="icon-btn is-danger" onClick={onDelete} aria-label="Xoá bản lời thoại này" title="Xoá">
                <Trash2 className="ic ic-sm" />
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => download(tr, 'txt', times, view)}>
                <Download className="ic ic-sm" /> .txt
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => download(tr, 'md', times, view)}>
                <Download className="ic ic-sm" /> .md
              </button>
            </div>
          </div>
          <div className={cn('tr-lines', !times && 'is-prose')} lang={view === 'translation' ? transcriptTarget(tr.lang) : tr.lang}>
            {shown.map((l, i) => (
              <div key={i} className={cn('tr-line', i === active && 'is-now')}>
                {times &&
                  (url && playable ? (
                    <button type="button" className="tr-time" onClick={() => seek(l.s)} aria-label={`Nghe từ ${clockOf(l.s)}`}>
                      {clockOf(l.s)}
                    </button>
                  ) : (
                    <time className="tr-time">{clockOf(l.s)}</time>
                  ))}
                <p>
                  {view === 'translation' ? l.v || l.t : l.t}
                  {view === 'both' && l.v && <em lang={transcriptTarget(tr.lang)}>{l.v}</em>}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}

/** Ticks down by itself. */
export function TimeLeft({ at }: { at: string }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <span className="badge badge-amber num">
      <Hourglass className="ic ic-xs" aria-hidden /> Tự xoá, {timeLeft(at)}
    </span>
  );
}
