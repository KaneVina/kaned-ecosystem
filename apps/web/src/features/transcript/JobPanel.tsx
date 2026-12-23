import { useEffect, useRef, useState } from 'react';
import { AudioLines, Check, FileVideo, RotateCcw, Save, Square } from 'lucide-react';
import { clockOf } from '@kaned/shared';
import { Progress } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { fmtBytes, fmtDuration } from '@/lib/format';
import { isSoundOnly } from './Composer';
import { isBusy, resetJob, retrySave, stopJob, targetLabel, type JobState, type Phase } from './job';

const mb = (n: number) => Math.round(n / 1024 / 1024);
const ORDER: Phase[] = ['opening', 'model', 'running', 'saving', 'translating', 'done'];

/** What the conversion is doing: steps, progress, and the words as they come. */
export function JobPanel({ job, onAgain }: { job: JobState; onAgain: () => void }) {
  const busy = isBusy(job.phase);
  const [, tick] = useState(0);
  useEffect(() => {
    if (job.phase !== 'running') return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [job.phase]);

  // The newest line stays in view, unless the reader has scrolled up.
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    if (box.current && stick.current) box.current.scrollTop = box.current.scrollHeight;
  }, [job.lines.length]);

  const here = ORDER.indexOf(job.phase);
  const steps = [
    { label: 'Chuẩn bị', from: 0, to: 1 },
    { label: 'Nhận dạng', from: 2, to: 2 },
    { label: 'Lưu', from: 3, to: 3 },
    ...(job.translate ? [{ label: 'Dịch', from: 4, to: 4 }] : []),
  ];

  let label = '';
  let value = 0;
  let side = '';
  if (job.phase === 'opening') label = 'Đang mở tệp…';
  else if (job.phase === 'model') {
    const { done, total } = job.model;
    value = total ? (done / total) * 100 : 0;
    label = total && done < total ? 'Đang tải bộ nhận dạng (chỉ lần đầu)…' : 'Đang khởi động bộ nhận dạng…';
    side = total && done < total ? `${mb(done)}/${mb(total)} MB` : '';
  } else if (job.phase === 'running') {
    value = job.seconds ? (job.at / job.seconds) * 100 : 0;
    label = job.stopped ? 'Đang dừng…' : `Đang nghe ${clockOf(job.at)} / ${clockOf(job.seconds)}`;
    const spent = (Date.now() - job.since) / 1000;
    side = job.at > 0 && !job.stopped ? `còn khoảng ${fmtDuration(Math.max(1, (spent / job.at) * (job.seconds - job.at)))}` : '';
  } else if (job.phase === 'saving') [label, value] = ['Đang lưu…', 100];
  else if (job.phase === 'translating') {
    label = `Đang dịch sang ${targetLabel(job.lang)}…`;
    value = (job.translated / Math.max(1, job.lines.length)) * 100;
    side = `${job.translated}/${job.lines.length} câu`;
  }

  const Icon = job.file && isSoundOnly(job.file) ? AudioLines : FileVideo;
  return (
    <section className="panel tr-card" aria-label="Đang chuyển">
      <div className="tr-file">
        <span className={cn('tr-file-ic tone-violet', job.phase === 'running' && 'is-live')} aria-hidden>
          {job.phase === 'running' ? (
            <span className="tr-wave">
              <i />
              <i />
              <i />
              <i />
            </span>
          ) : (
            <Icon className="ic" />
          )}
        </span>
        <div className="tr-file-text">
          <b title={job.file?.name}>{job.file?.name}</b>
          <small>{job.seconds ? `Dài ${clockOf(job.seconds)}` : fmtBytes(job.file?.size ?? 0)}</small>
        </div>
        {busy && job.phase !== 'saving' && job.phase !== 'translating' && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={stopJob} disabled={job.stopped}>
            <Square className="ic ic-xs" /> {job.phase === 'running' ? 'Dừng' : 'Huỷ'}
          </button>
        )}
      </div>

      {busy && (
        <div className="tr-progress">
          <ol className="tr-steps">
            {steps.map((s) => (
              <li key={s.label} className={cn(here > s.to && 'is-done', here >= s.from && here <= s.to && 'is-on')} aria-current={here >= s.from && here <= s.to ? 'step' : undefined}>
                <span aria-hidden>{here > s.to && <Check className="ic ic-xs" />}</span>
                {s.label}
              </li>
            ))}
          </ol>
          <Progress value={value} />
          <p className="tr-status">
            <span role="status">{label}</span>
            <span className="num">{side}</span>
          </p>
        </div>
      )}

      {job.phase === 'error' && (
        <div className="tr-fail">
          <div className="bt-errors" role="alert">
            <p>{job.error}</p>
          </div>
          <div className="bt-bar">
            {job.lines.length > 0 && (
              <button type="button" className="btn btn-primary btn-sm" onClick={retrySave}>
                <Save className="ic ic-sm" /> Lưu lại
              </button>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={onAgain}>
              <RotateCcw className="ic ic-sm" /> Thử lại từ đầu
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetJob}>
              Chọn tệp khác
            </button>
          </div>
        </div>
      )}

      {job.lines.length > 0 && (
        <div
          ref={box}
          className="tr-live"
          tabIndex={0}
          aria-label="Lời thoại đã nhận dạng"
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          }}
        >
          {job.lines.map((l, i) => (
            <p key={i}>
              <time>{clockOf(l.s)}</time>
              <span>
                {l.t}
                {l.v && <em>{l.v}</em>}
              </span>
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
