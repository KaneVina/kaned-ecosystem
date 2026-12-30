import { useEffect, useState } from 'react';
import { TRANSCRIPT_LANGS, TRANSCRIPT_LANG_LABELS } from '@kaned/shared';
import { modelMB, modelReady } from '../transcript/engine/models';
import { fmtTime, parseTime, type Control, type Options } from './formats';

type Set = <K extends keyof Options>(k: K, v: Options[K]) => void;

/** The settings of the chosen format, each with a value that already works. */
export function Settings({ controls, value, onChange, media, disabled }: { controls: Control[]; value: Options; onChange: Set; media: File | null; disabled?: boolean }) {
  return (
    <fieldset className="cvo" disabled={disabled}>
      <legend className="sr-only">Tuỳ chọn</legend>
      {controls.filter((c) => c.kind !== 'pick' || !c.when || c.when(value)).map((c) => (
        <div key={c.key + c.kind} className={`cvo-row is-${c.kind}`}>
          {c.kind === 'pick' && (
            <>
              <span className="cvo-label" id={`cvo-${c.key}`}>
                {c.label}
              </span>
              <div className="seg cvo-seg" role="group" aria-labelledby={`cvo-${c.key}`}>
                {c.choices.map((x) => (
                  <button key={String(x.value)} type="button" aria-pressed={value[c.key] === x.value} onClick={() => onChange(c.key, x.value as never)}>
                    {x.label}
                  </button>
                ))}
              </div>
            </>
          )}
          {c.kind === 'speech' && <Speech label={c.label} busy={disabled} value={value.speech} onChange={(v) => onChange('speech', v)} />}
          {c.kind === 'slide' && (
            <label className="cvo-slide">
              <span className="cvo-label">
                {c.label}
                <b>
                  {String(value[c.key])}
                  {c.unit}
                </b>
              </span>
              <input
                type="range"
                min={c.min}
                max={c.max}
                step={c.step}
                value={Number(value[c.key])}
                style={{ '--at': `${((Number(value[c.key]) - c.min) / (c.max - c.min)) * 100}%` } as React.CSSProperties}
                onChange={(e) => onChange(c.key, Number(e.target.value) as never)}
              />
            </label>
          )}
          {c.kind === 'size' && <SizeBox value={value.resize} onChange={(v) => onChange('resize', v)} label={c.label} />}
          {c.kind === 'pages' && (
            <label className="cvo-field">
              <span className="cvo-label">{c.label}</span>
              <input className="input" value={value.pages} placeholder="Tất cả, hoặc 1-3, 5" inputMode="text" autoComplete="off" onChange={(e) => onChange('pages', e.target.value)} aria-invalid={Boolean(value.pages.trim() && !/^[\d\s,;-]+$/.test(value.pages)) || undefined} />
            </label>
          )}
          {c.kind === 'trim' && <Trim file={media} start={value.start} end={value.end} onChange={onChange} label={c.label} />}
          {c.note && <p className="cvo-note">{c.note}</p>}
        </div>
      ))}
    </fieldset>
  );
}

/** Which language to listen for. Each has its own model, downloaded the first time it is used. */
function Speech({ label, busy, value, onChange }: { label: string; busy?: boolean; value: Options['speech']; onChange: (v: Options['speech']) => void }) {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    if (busy) return; // looked up again when the work ends: by then it may be here
    let on = true;
    setReady(null);
    void modelReady(value).then((r) => on && setReady(r));
    return () => void (on = false);
  }, [value, busy]);
  return (
    <>
      <span className="cvo-label" id="cvo-speech">
        {label}
      </span>
      <div className="seg cvo-seg" role="group" aria-labelledby="cvo-speech">
        {TRANSCRIPT_LANGS.map((l) => (
          <button key={l} type="button" aria-pressed={value === l} onClick={() => onChange(l)}>
            {TRANSCRIPT_LANG_LABELS[l]}
          </button>
        ))}
      </div>
      {ready === false && !busy && <p className="cvo-note">Lần đầu cần tải bộ nhận dạng ({modelMB(value)} MB), những lần sau dùng ngay.</p>}
    </>
  );
}

const SIZES = [
  ['25%', '25%'],
  ['50%', '50%'],
  ['1920', '1920'],
  ['1280', '1280'],
  ['800', '800'],
] as const;
function SizeBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const known = SIZES.some(([v]) => v === value);
  const [text, setText] = useState(known ? '' : value);
  return (
    <>
      <span className="cvo-label" id="cvo-size">
        {label}
      </span>
      <div className="seg cvo-seg" role="group" aria-labelledby="cvo-size">
        {SIZES.map(([v, l]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => {
              setText('');
              onChange(v);
            }}
          >
            {l}
          </button>
        ))}
      </div>
      <label className="cvo-inline">
        <span>Cạnh dài khác:</span>
        <input
          className="input"
          inputMode="numeric"
          placeholder="1600"
          value={text}
          onChange={(e) => {
            const t = e.target.value.replace(/\D/g, '').slice(0, 5);
            setText(t);
            onChange(Number(t) >= 16 ? t : '50%');
          }}
        />
        <span>px</span>
      </label>
    </>
  );
}

/** Start and end of the part to keep: two handles when the length is known, and always two boxes. */
function Trim({ file, start, end, onChange, label }: { file: File | null; start: number; end: number; onChange: Set; label: string }) {
  const [long, setLong] = useState(0);
  const [a, setA] = useState(start ? fmtTime(start) : '');
  const [b, setB] = useState(end ? fmtTime(end) : '');
  useEffect(() => {
    setLong(0);
    if (!file) return;
    let dead = false;
    void import('./engine/media').then((m) => m.probe(file)).then((p) => !dead && p && setLong(p.seconds), () => undefined);
    return () => {
      dead = true;
    };
  }, [file]);
  const stop = end || long;
  const put = (s: number, e: number) => {
    onChange('start', s);
    onChange('end', long && e >= long - 0.05 ? 0 : e);
    setA(s ? fmtTime(s) : '');
    setB(long && e >= long - 0.05 ? '' : fmtTime(e));
  };
  const step = long > 600 ? 1 : long > 60 ? 0.5 : 0.1;
  const type = (which: 'start' | 'end', text: string) => {
    if (which === 'start') setA(text);
    else setB(text);
    const v = parseTime(text);
    if (v !== null) onChange(which, v);
  };
  const badA = Boolean(a) && parseTime(a) === null;
  const badB = (Boolean(b) && parseTime(b) === null) || Boolean(stop && start >= stop);
  return (
    <>
      <span className="cvo-label">
        {label}
        {long > 0 && <b>{fmtTime(Math.max(0, stop - start))}</b>}
      </span>
      {long > 0 && (
        <div className="cvo-two" style={{ '--a': `${(start / long) * 100}%`, '--b': `${(stop / long) * 100}%` } as React.CSSProperties}>
          <input type="range" min={0} max={long} step={step} value={start} aria-label="Bắt đầu" aria-valuetext={fmtTime(start)} onChange={(e) => put(Math.min(Number(e.target.value), stop - step), stop)} />
          <input type="range" min={0} max={long} step={step} value={stop} aria-label="Kết thúc" aria-valuetext={fmtTime(stop)} onChange={(e) => put(start, Math.max(Number(e.target.value), start + step))} />
        </div>
      )}
      <div className="cvo-times">
        <label>
          <span>Từ</span>
          <input className="input" value={a} placeholder="0:00" inputMode="text" aria-invalid={badA || undefined} onChange={(e) => type('start', e.target.value)} />
        </label>
        <label>
          <span>đến</span>
          <input className="input" value={b} placeholder={long ? fmtTime(long) : 'hết'} inputMode="text" aria-invalid={badB || undefined} onChange={(e) => type('end', e.target.value)} />
        </label>
      </div>
    </>
  );
}
