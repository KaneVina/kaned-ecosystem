import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import type { Frame } from './engine/image';
import type { Item } from './useConvert';

const FULL: Frame = { x: 0, y: 0, w: 1, h: 1 };
const RATIOS: [string, number | null][] = [
  ['Tự do', null],
  ['1:1', 1],
  ['Ảnh thẻ 3:4', 3 / 4],
  ['4:3', 4 / 3],
  ['16:9', 16 / 9],
];
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
type Handle = (typeof HANDLES)[number] | 'move';
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** The largest frame of a shape (width over height, in the picture's own fractions), in the middle. */
function centred(ratio: number): Frame {
  const w = Math.min(1, ratio);
  const h = Math.min(1, 1 / ratio);
  const k = 0.92;
  return { x: (1 - w * k) / 2, y: (1 - h * k) / 2, w: w * k, h: h * k };
}

/** Pictures one after another: drag the frame, pick a shape, go on. */
export function CropDialog({ items, onClose, onDone }: { items: Item[]; onClose: () => void; onDone: (frames: Record<string, Frame>) => void }) {
  const [n, setN] = useState(0);
  const [frames, setFrames] = useState<Record<string, Frame>>({});
  const [ratio, setRatio] = useState(0);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const item = items[n];
  const f = (item && frames[item.id]) || { x: 0.06, y: 0.06, w: 0.88, h: 0.88 };
  const set = (next: Frame) => item && setFrames((s) => ({ ...s, [item.id]: next }));
  const lock = RATIOS[ratio]![1];
  const own = lock && size ? (lock * size.h) / size.w : null;

  useEffect(() => {
    if (!item) return;
    let url: string | null = null;
    let dead = false;
    setSize(null);
    setSrc(null);
    // The same reader as the converter, so HEIC and TIFF show too.
    void import('./engine/image').then(async (m) => {
      const p = await m.read(item.file);
      const s = Math.min(1, 1600 / Math.max(p.width, p.height));
      const blob = await m.encode(m.draw(p, p.width * s, p.height * s), 'image/png');
      if (dead) return;
      setSize({ w: p.width, h: p.height });
      setSrc((url = URL.createObjectURL(blob)));
    }).catch(() => undefined);
    return () => {
      dead = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [item]);

  const grab = (h: Handle) => (e: RPointerEvent) => {
    if (e.button) return;
    e.preventDefault();
    e.stopPropagation();
    const box = stage.current!.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY, f };
    const min = 0.04;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - start.x) / box.width;
      const dy = (ev.clientY - start.y) / box.height;
      const a = start.f;
      if (h === 'move') return set({ ...a, x: clamp(a.x + dx, 0, 1 - a.w), y: clamp(a.y + dy, 0, 1 - a.h) });
      let x0 = a.x;
      let y0 = a.y;
      let x1 = a.x + a.w;
      let y1 = a.y + a.h;
      if (h.includes('w')) x0 = clamp(x0 + dx, 0, x1 - min);
      if (h.includes('e')) x1 = clamp(x1 + dx, x0 + min, 1);
      if (h.includes('n')) y0 = clamp(y0 + dy, 0, y1 - min);
      if (h.includes('s')) y1 = clamp(y1 + dy, y0 + min, 1);
      if (own) {
        // Keep the shape: the side being pulled leads, the other follows from the corner opposite.
        let w = x1 - x0;
        let hh = y1 - y0;
        if (h === 'n' || h === 's') w = hh * own;
        else hh = w / own;
        const left = h.includes('w');
        const top = h.includes('n');
        const roomW = left ? x1 : 1 - x0;
        const roomH = top ? y1 : 1 - y0;
        const k = Math.min(1, roomW / w, roomH / hh);
        w *= k;
        hh *= k;
        if (left) x0 = x1 - w;
        else x1 = x0 + w;
        if (top) y0 = y1 - hh;
        else y1 = y0 + hh;
      }
      set({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  };

  const nudge = (e: React.KeyboardEvent) => {
    const d = e.shiftKey ? 0.05 : 0.01;
    const by = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
    if (!by) return;
    e.preventDefault();
    set({ ...f, x: clamp(f.x + by[0]!, 0, 1 - f.w), y: clamp(f.y + by[1]!, 0, 1 - f.h) });
  };

  const px = useMemo(() => (size ? `${Math.max(1, Math.round(size.w * f.w))} × ${Math.max(1, Math.round(size.h * f.h))} px` : ''), [size, f.w, f.h]);
  const last = n === items.length - 1;
  const finish = (same: boolean) => onDone(Object.fromEntries(items.map((i, k) => [i.id, same && k >= n ? f : (frames[i.id] ?? f)])));

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      className="cvc"
      title="Cắt ảnh"
      description={items.length > 1 ? `Ảnh ${n + 1} trong ${items.length}: ${item?.file.name}` : item?.file.name}
      footer={
        <>
          <span className="cvc-px">{px}</span>
          {items.length > 1 && !last && (
            <button type="button" className="btn btn-secondary" onClick={() => finish(true)}>
              Dùng khung này cho {items.length - n} ảnh
            </button>
          )}
          <button type="button" className="btn btn-primary" disabled={!size} onClick={() => (set(f), last ? finish(false) : setN(n + 1))}>
            {last ? 'Cắt ảnh' : 'Ảnh tiếp theo'}
            {last ? <Check className="ic ic-sm" /> : <ArrowRight className="ic ic-sm" />}
          </button>
        </>
      }
    >
      <div className="seg cvc-shapes" role="group" aria-label="Tỉ lệ khung">
        {RATIOS.map(([l, r], i) => (
          <button
            key={l}
            type="button"
            aria-pressed={ratio === i}
            onClick={() => {
              setRatio(i);
              if (r && size) set(centred((r * size.h) / size.w));
            }}
          >
            {l}
          </button>
        ))}
        <button type="button" onClick={() => (setRatio(0), set(FULL))}>
          Cả ảnh
        </button>
      </div>
      <div className="cvc-room">
        {src && size ? (
          <div className="cvc-stage" ref={stage} style={{ aspectRatio: `${size.w} / ${size.h}`, '--r': size.w / size.h } as React.CSSProperties}>
            <img src={src} alt="" draggable={false} />
            <div className="cvc-frame" tabIndex={0} role="group" aria-label={`Khung cắt, ${px}. Dùng phím mũi tên để dời.`} onKeyDown={nudge} onPointerDown={grab('move')} style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.w * 100}%`, height: `${f.h * 100}%` }}>
              <i className="cvc-third" />
              {HANDLES.map((h) => (
                <span key={h} className={`cvc-h is-${h}`} onPointerDown={grab(h)} />
              ))}
            </div>
          </div>
        ) : (
          <div className="cvc-wait" />
        )}
      </div>
    </Modal>
  );
}
