import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowLeft, Check, CloudAlert, Copy, Download, Hourglass, Languages, Loader2, PencilLine, Play, RefreshCw, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { TRANSCRIPT_LANG_LABELS, clockOf, transcriptFileName, transcriptParagraphs, transcriptTarget, transcriptText, type TranscriptDto, type TranscriptView } from '@kaned/shared';
import { useToast } from '@/providers/ToastProvider';
import { cn } from '@/lib/cn';
import { toApiError } from '@/lib/api';
import { logTool } from '@/lib/track';
import { saveBlob } from '@/features/tools/DropZone';
import { oneKey, translateLine, translateNext } from './api';
import { isSoundOnly } from './Composer';
import { apply, correct, settled, useSaveState } from './edits';
import { EditText, ReadText } from './LineText';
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

/** The words of a line, or their translation. */
type Field = 't' | 'v';
interface Draft {
  n: number;
  field: Field;
  caret: number | null;
}

/** One finished transcript: read it, play it against the file, correct it line by line, take it away as .md or .txt. */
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

  // `n`: the line's number in the transcript, which stays the same when others are removed.
  const shown = useMemo(() => (times ? tr.lines.map((l, n) => ({ ...l, n })).filter((l) => l.t) : transcriptParagraphs(tr.lines).map((l, n) => ({ ...l, n }))), [tr.lines, times]);
  const active = useMemo(() => {
    let at = -1;
    for (let i = 0; i < shown.length && shown[i]!.s <= now + 0.05; i++) at = i;
    return at;
  }, [shown, now]);

  /** Where playback pauses by itself: the end of a line played on its own. */
  const stopAt = useRef<number | null>(null);
  const seek = (s: number, until: number | null = null) => {
    if (!media.current) return;
    media.current.currentTime = s;
    stopAt.current = until;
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
        await settled(tr.id); // translate what has been corrected, not what was there before
        const r = await translateNext(tr.id);
        left = r.left;
        // Only the translations that were missing: a line being corrected right now keeps its text.
        qc.setQueryData<TranscriptDto>(oneKey(tr.id), (cur) => cur && { ...cur, translated: left === 0, lines: cur.lines.map((l, i) => (l.v === undefined && r.lines[i - r.from]?.v !== undefined ? { ...l, v: r.lines[i - r.from]!.v } : l)) });
        if (mounted.current) setTranslating(r.from + r.lines.length);
      }
    } catch (e) {
      toast.error('Chưa dịch xong', toApiError(e).message);
    } finally {
      if (mounted.current) setTranslating(null);
      void qc.invalidateQueries({ queryKey: ['transcripts', 'list'] });
    }
  };

  /* ── corrections ── */
  const [draft, setDraft] = useState<Draft | null>(null);
  const typed = useRef<string | null>(null); // null until something is typed
  const [stale, setStale] = useState<ReadonlySet<number>>(new Set()); // corrected since their translation was made
  const [again, setAgain] = useState<number | null>(null);
  const save = useSaveState(tr.id);
  const latest = () => qc.getQueryData<TranscriptDto>(oneKey(tr.id)) ?? tr;
  const mark = (n: number, on: boolean) =>
    setStale((s) => {
      const next = new Set(s);
      if (on) next.add(n);
      else next.delete(n);
      return next;
    });

  const removeLine = (n: number) => {
    const line = latest().lines[n]!;
    setDraft(null);
    typed.current = null;
    correct(qc, tr.id, { n, t: '' });
    toast.toast({ tone: 'info', title: `Đã bỏ câu ở ${clockOf(line.s)}`, action: { label: 'Hoàn tác', onClick: () => correct(qc, tr.id, { n, t: line.t }) }, duration: 8000 });
  };
  /** Keeps what has been typed in the open field. Also called before a download: phones do not leave the field on a tap. */
  const keep = () => {
    const text = typed.current;
    typed.current = null;
    if (!draft || text === null) return;
    const { n, field } = draft;
    const line = latest().lines[n]!;
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean === (line[field] ?? '')) return;
    if (field === 't' && !clean) return removeLine(n);
    correct(qc, tr.id, { n, [field]: clean });
    if (line.v !== undefined) mark(n, field === 't');
  };
  const edit = (d: Draft | null) => {
    keep();
    setDraft(d);
  };
  const pressed = useRef(false);
  useEffect(() => {
    const down = () => void (pressed.current = true);
    const up = () => void (pressed.current = false);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, []);
  /** The field closes once the press that left it is over: closing moves the lines below, and the press would miss its target. */
  const leave = (d: Draft) => {
    keep();
    const close = () => {
      if (pressed.current) return void window.setTimeout(close, 60);
      setDraft((cur) => (cur === d ? null : cur));
    };
    window.setTimeout(close, 60);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // A Vietnamese keyboard may still be putting a word together: that Enter is its own.
    if (e.nativeEvent.isComposing || !draft) return;
    if (e.key === 'Escape') {
      typed.current = null;
      setDraft(null);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const i = shown.findIndex((l) => l.n === draft.n);
      const next = shown[i + (e.shiftKey ? -1 : 1)];
      edit(next ? { n: next.n, field: draft.field, caret: null } : null);
    }
  };
  const retranslate = async (n: number) => {
    keep();
    setDraft(null);
    setAgain(n);
    try {
      await settled(tr.id);
      const v = await translateLine(tr.id, n);
      apply(qc, tr.id, { n, v });
      mark(n, false);
    } catch (e) {
      toast.error('Chưa dịch lại được câu này', toApiError(e).message);
    } finally {
      setAgain(null);
    }
  };
  const take = (format: 'md' | 'txt') => {
    edit(null);
    download(latest(), format, times, view);
  };
  // Leaving the page with a field open keeps it too.
  const keepLatest = useRef(keep);
  keepLatest.current = keep;
  useEffect(() => () => keepLatest.current(), []);

  const copy = () => {
    edit(null);
    return navigator.clipboard
      .writeText(transcriptText(latest(), { format: 'txt', times, view }))
      .then(() => toast.success('Đã sao chép lời thoại'))
      .catch(() => toast.error('Trình duyệt chặn sao chép'));
  };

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
              onTimeUpdate={(e) => {
                const at = e.currentTarget.currentTime;
                setNow(at);
                if (stopAt.current !== null && at >= stopAt.current) {
                  stopAt.current = null;
                  e.currentTarget.pause();
                }
              }}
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
              {save.touched && (
                <span className={cn('tr-save', save.state === 'failed' && 'is-failed')} role="status">
                  {save.state === 'saving' ? <Loader2 className="ic ic-xs spin" /> : save.state === 'failed' ? <CloudAlert className="ic ic-xs" /> : <Check className="ic ic-xs" />}
                  {save.state === 'saving' ? 'Đang lưu…' : save.state === 'failed' ? 'Chưa lưu được' : 'Đã lưu bản sửa'}
                  {save.state === 'failed' && (
                    <button type="button" title={save.error} onClick={() => void settled(tr.id)}>
                      Thử lại
                    </button>
                  )}
                </span>
              )}
            </p>
          </header>
          <div className="tr-tools">
            {some && (
              <div className="seg" role="group" aria-label="Phần hiển thị">
                {VIEWS.map((v) => (
                  <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => {
                      edit(null);
                      setView(v.id);
                    }}>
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
              <input type="checkbox" className="switch" checked={times} onChange={(e) => {
                  edit(null);
                  setTimes(e.target.checked);
                }} />
              Mốc thời gian
            </label>
            <div className="tr-acts">
              <button type="button" className="icon-btn" onClick={() => void copy()} aria-label="Sao chép lời thoại" title="Sao chép">
                <Copy className="ic ic-sm" />
              </button>
              <button type="button" className="icon-btn is-danger" onClick={onDelete} aria-label="Xoá bản lời thoại này" title="Xoá">
                <Trash2 className="ic ic-sm" />
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => take('txt')}>
                <Download className="ic ic-sm" /> .txt
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => take('md')}>
                <Download className="ic ic-sm" /> .md
              </button>
            </div>
          </div>
          <p className="tr-hint">
            <PencilLine className="ic ic-xs" aria-hidden />
            {times ? (
              <span>
                Bấm vào câu bất kỳ để sửa. <span className="tr-keys">Enter lưu và sang câu sau, Esc bỏ thay đổi. </span>Tệp tải về luôn là bản đã sửa.
              </span>
            ) : (
              <span>Bật “Mốc thời gian” để sửa từng câu.</span>
            )}
          </p>
          <div className={cn('tr-lines', !times && 'is-prose')}>
            {!shown.length && <p className="tr-hint">Bạn đã bỏ hết các câu trong bản này.</p>}
            {shown.map((l, i) => {
              const canPlay = Boolean(url) && playable;
              const editing = draft?.n === l.n && times ? draft : null;
              const fields: Field[] = view === 'both' ? (l.v !== undefined || editing?.field === 'v' ? ['t', 'v'] : ['t']) : view === 'translation' ? ['v'] : ['t'];
              return (
                <div key={l.n} className={cn('tr-line', i === active && 'is-now', editing && 'is-editing')}>
                  {times &&
                    (canPlay ? (
                      <button type="button" className="tr-time" onClick={() => seek(l.s)} aria-label={`Nghe từ ${clockOf(l.s)}`}>
                        {clockOf(l.s)}
                      </button>
                    ) : (
                      <time className="tr-time">{clockOf(l.s)}</time>
                    ))}
                  <div className="tr-text">
                    {fields.map((field) => {
                      const text = (field === 'v' && view === 'translation' && !times ? l.v || l.t : l[field]) ?? '';
                      const look = cn(field === 'v' && view === 'both' && 'is-second');
                      const lang = field === 'v' ? transcriptTarget(tr.lang) : tr.lang;
                      const label = `${field === 'v' ? 'Bản dịch' : 'Câu'} ở ${clockOf(l.s)}`;
                      if (!times)
                        return (
                          <p key={field} className={look} lang={lang}>
                            {text}
                          </p>
                        );
                      if (editing?.field === field)
                        return (
                          <EditText
                            key={field}
                            start={text}
                            caret={editing.caret}
                            label={label}
                            lang={lang}
                            className={look}
                            onChange={(x) => (typed.current = x)}
                            onKey={onKey}
                            onLeave={() => leave(editing)}
                          />
                        );
                      return <ReadText key={field} text={text} placeholder="Chưa có bản dịch" label={`Sửa ${label.toLowerCase()}`} lang={lang} className={look} onEdit={(caret) => edit({ n: l.n, field, caret })} />;
                    })}
                    {/* Pressing these must not take the caret out of the field first. */}
                    {editing && (
                      <div className="tr-line-acts" onMouseDown={(e) => e.preventDefault()}>
                        {canPlay && (
                          <button type="button" onClick={() => seek(l.s, l.e + 0.15)}>
                            <Play className="ic ic-xs" /> Nghe câu này
                          </button>
                        )}
                        {some && (
                          <button type="button" onClick={() => void retranslate(l.n)} disabled={again !== null}>
                            <RefreshCw className="ic ic-xs" /> Dịch lại câu này
                          </button>
                        )}
                        <button type="button" className="is-danger" onClick={() => removeLine(l.n)}>
                          <Trash2 className="ic ic-xs" /> Bỏ câu này
                        </button>
                      </div>
                    )}
                    {!editing && times && view !== 'source' && (again === l.n || stale.has(l.n)) && (
                      <button type="button" className="tr-stale" onClick={() => void retranslate(l.n)} disabled={again !== null}>
                        {again === l.n ? <Loader2 className="ic ic-xs spin" /> : <RefreshCw className="ic ic-xs" />}
                        {again === l.n ? 'Đang dịch lại…' : 'Câu gốc đã sửa, dịch lại'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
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
