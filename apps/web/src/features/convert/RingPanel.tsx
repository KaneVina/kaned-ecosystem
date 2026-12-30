import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { cn } from '@/lib/cn';
import { FAMILIES, fmtSize, type Family, type Target } from './formats';
import { FAMILY_ICON } from './look';
import { Ring } from './Ring';
import { Settings } from './Settings';
import type { Converter } from './useConvert';

const count = (n: number, f: Family) => `${n} ${FAMILIES[f].one}`;

/** The ring with its two sides, the button in its middle, and the settings of what is chosen. */
export function RingPanel({ c, onStart, onDone }: { c: Converter; onStart: (t: Target) => void; onDone?: () => void }) {
  const [over, setOver] = useState<Target | null>(null);
  const { family, group, job, fresh } = c;
  // What is chosen on the other side waits there.
  const target = c.target?.face === c.side ? c.target : null;
  if (!family) return null;
  const shown = c.targets.filter((t) => t.face === c.side);
  const mine = fresh?.family === family && fresh.to === target?.id ? fresh : null;
  const Icon = FAMILY_ICON[family];
  const say = over ?? target;
  const mood = job ? 'busy' : mine ? 'done' : 'ready';
  const pct = Math.round((job?.progress ?? 0) * 100);
  return (
    <section className="cvp" aria-label="Chọn định dạng">
      {c.faces.length > 1 && (
        <div className="seg cvp-faces" role="group" aria-label="Việc cần làm">
          {c.faces.map((f) => (
            <button key={f} type="button" aria-pressed={c.side === f} disabled={Boolean(job)} onClick={() => c.setFace(f)}>
              {f ? 'Chỉnh sửa' : 'Đổi định dạng'}
            </button>
          ))}
        </div>
      )}
      <Ring
        targets={shown}
        picked={(job?.target ?? target)?.id ?? null}
        label={`${count(group.length, family)} đổi thành`}
        mood={mood}
        progress={job ? Math.max(0.02, job.progress) : mine ? 1 : 0}
        onPick={(t) => !job && c.pick(family, t)}
        onPoint={setOver}
      >
        {job ? (
          <button type="button" className="cvm is-busy" onClick={c.stop}>
            <b className="cvm-pct">{pct}%</b>
            <span>{job.total > 1 ? `Tệp ${Math.min(job.done + 1, job.total)}/${job.total}` : job.target.label}</span>
            <em>Dừng</em>
          </button>
        ) : mine ? (
          <button type="button" className="cvm is-done" onClick={() => void c.save(mine.list).then(onDone)}>
            <Check className="cvm-check" strokeWidth={3} aria-hidden />
            <b>Tải về</b>
            <span>{mine.list.length > 1 ? `${mine.list.length} tệp, ${fmtSize(mine.list.reduce((a, x) => a + x.blob.size, 0))}` : fmtSize(mine.list[0]!.blob.size)}</span>
          </button>
        ) : target ? (
          <button type="button" className="cvm is-go" key={target.id} onClick={() => onStart(target)}>
            <b className={cn(target.label.length > 9 && 'is-long')}>{target.label}</b>
            <span>
              {target.id === 'speech' ? 'Bắt đầu' : target.goes ? 'Mở công cụ' : target.id === 'crop' ? 'Mở khung cắt' : target.face ? 'Bắt đầu' : 'Đổi ngay'}
              <ArrowRight className="ic ic-sm" aria-hidden />
            </span>
          </button>
        ) : (
          <div className="cvm is-wait">
            <Icon className="cvm-ic" strokeWidth={1.7} aria-hidden />
            <b>{count(group.length, family)}</b>
            <span>{fmtSize(group.reduce((a, i) => a + i.file.size, 0))}</span>
          </div>
        )}
      </Ring>
      <p className="cvp-hint" aria-live={job?.say ? 'off' : 'polite'}>
        {job ? (job.say ?? 'Đang làm ngay trên máy của bạn') : mine ? (mine.bad ? `${mine.bad} tệp chưa đổi được, xem lý do ở danh sách.` : 'Xong. Bấm giữa vòng để tải về.') : say ? say.hint : 'Chọn một ô trên vòng tròn'}
      </p>
      {job?.words && <p className="cvp-words">{job.words}</p>}
      {target?.controls && !target.goes && <Settings key={`${family}${target.id}`} controls={target.controls} value={c.options} onChange={c.setOption} media={family === 'video' || family === 'audio' ? (group[0]?.file ?? null) : null} disabled={Boolean(job)} />}
    </section>
  );
}

