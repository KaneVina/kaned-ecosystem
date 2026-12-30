import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { dragTargets, FAMILIES, familyOfMime, type Can, type Family, type Target } from './formats';
import { FAMILY_ICON } from './look';
import { Ring } from './Ring';
import { keepInside, sliceAt } from './ringShape';

const SIZE = 340;

interface Drag {
  family: Family | null;
  count: number;
  x: number;
  y: number;
}

/**
 * Files dragged over the page: the ring opens at the pointer as soon as it slows down, and dropping on a slice
 * converts at once. Browsers tell only the files' types while they are dragged; files of several kinds, or of a kind
 * they do not know, are simply added to the list.
 */
export function DragRing({ can, onDrop, off }: { can: Can; onDrop: (files: File[], target: Target | null, family: Family | null) => void; off?: boolean }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState(-1);
  const [face, setFace] = useState<0 | 1>(0);
  const live = useRef({ drag, over, face });
  live.current = { drag, over, face };
  const drop = useRef(onDrop);
  drop.current = onDrop;
  const flip = useRef<HTMLButtonElement>(null);

  const all = drag?.family ? dragTargets(drag.family, drag.count, can) : [];
  const shown = all.filter((t) => t.face === face && t.id !== 'crop').slice(0, 9);
  const list = useRef(shown);
  list.current = shown;

  useEffect(() => {
    if (off) return;
    let depth = 0;
    let from = 0;
    let last: { x: number; y: number; t: number } | null = null;
    let turning: ReturnType<typeof setTimeout> | null = null;
    const isFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files'));
    const end = () => {
      depth = 0;
      last = null;
      if (turning) clearTimeout(turning);
      turning = null;
      setDrag(null);
      setOver(-1);
      setFace(0);
    };
    const enter = (e: DragEvent) => {
      if (!isFiles(e)) return;
      e.preventDefault();
      if (!depth++) from = performance.now();
    };
    const leave = (e: DragEvent) => {
      if (!isFiles(e)) return;
      if (--depth <= 0) end();
    };
    const move = (e: DragEvent) => {
      if (!isFiles(e)) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'copy';
      const now = performance.now();
      const { drag: d } = live.current;
      if (!d) {
        const slow = last ? Math.hypot(e.clientX - last.x, e.clientY - last.y) / Math.max(1, now - last.t) < 0.5 : false;
        if (!last || now - last.t > 40) last = { x: e.clientX, y: e.clientY, t: now };
        if (!(slow && now - from > 120) && now - from < 420) return;
        const items = [...(e.dataTransfer?.items ?? [])].filter((i) => i.kind === 'file');
        const kinds = new Set(items.map((i) => familyOfMime(i.type)));
        const [family] = kinds;
        const [x, y] = keepInside(e.clientX, e.clientY, innerWidth, innerHeight, SIZE / 2 + 26);
        setDrag({ family: kinds.size === 1 ? (family ?? null) : null, count: Math.max(1, items.length), x, y });
        return;
      }
      if (!d.family) return;
      setOver(sliceAt(e.clientX - d.x, e.clientY - d.y, list.current.length, SIZE / 400));
      // Resting on the other side's name turns the ring over: there is no click while dragging.
      const b = flip.current?.getBoundingClientRect();
      const on = b && e.clientX > b.left - 6 && e.clientX < b.right + 6 && e.clientY > b.top - 6 && e.clientY < b.bottom + 6;
      if (on && !turning) turning = setTimeout(() => {
        setFace((f) => (f ? 0 : 1));
        turning = null;
      }, 320);
      else if (!on && turning) {
        clearTimeout(turning);
        turning = null;
      }
    };
    const done = (e: DragEvent) => {
      if (!isFiles(e)) return;
      e.preventDefault();
      const { drag: d, over: o } = live.current;
      const files = [...(e.dataTransfer?.files ?? [])];
      const t = d && o >= 0 ? (list.current[o] ?? null) : null;
      end();
      if (files.length) drop.current(files, t, d?.family ?? null);
    };
    addEventListener('dragenter', enter);
    addEventListener('dragleave', leave);
    addEventListener('dragover', move);
    addEventListener('drop', done);
    return () => {
      removeEventListener('dragenter', enter);
      removeEventListener('dragleave', leave);
      removeEventListener('dragover', move);
      removeEventListener('drop', done);
      if (turning) clearTimeout(turning);
    };
  }, [off]);

  if (!drag) return null;
  const Icon = FAMILY_ICON[drag.family ?? 'other'];
  const t = shown[over];
  const sides = new Set(all.filter((x) => x.id !== 'crop').map((x) => x.face)).size;
  return createPortal(
    <div className="cvd" aria-hidden>
      <div className="cvd-at" style={{ left: drag.x, top: drag.y, '--w': `${SIZE}px` } as CSSProperties}>
        {drag.family ? (
          <>
            <Ring targets={shown} picked={t?.id ?? null} label="">
              <div className={t ? 'cvm is-name' : 'cvm is-wait'}>
                {t ? (
                  <>
                    <b className={t.label.length > 9 ? 'is-long' : undefined}>{t.label}</b>
                    <span>Thả để {t.goes ? 'mở' : t.face ? 'làm ngay' : 'đổi ngay'}</span>
                  </>
                ) : (
                  <>
                    <Icon className="cvm-ic" strokeWidth={1.7} />
                    <b>{drag.count} {FAMILIES[drag.family].one}</b>
                    <span>Thả để thêm</span>
                  </>
                )}
              </div>
            </Ring>
            {sides > 1 && (
              <button ref={flip} type="button" className="cvd-flip" tabIndex={-1}>
                {face ? 'Đổi định dạng' : 'Chỉnh sửa'}
              </button>
            )}
          </>
        ) : (
          <div className="cvd-any">
            <Icon strokeWidth={1.6} />
            <b>Thả để thêm {drag.count > 1 ? `${drag.count} tệp` : 'tệp'}</b>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
