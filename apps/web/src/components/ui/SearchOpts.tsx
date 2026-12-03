import { cn } from '@/lib/cn';
import './searchOpts.css';

/** The two find options of a code editor: match case (Aa) and whole word (ab). */
export function SearchOpts({ cs, ww, onChange, size = 'md' }: { cs: boolean; ww: boolean; onChange: (v: { cs: boolean; ww: boolean }) => void; size?: 'sm' | 'md' }) {
  return (
    <div className={cn('sopts', size === 'sm' && 'is-sm')} role="group" aria-label="Kiểu tìm">
      <button
        type="button"
        className={cn('sopt', cs && 'is-on')}
        aria-pressed={cs}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onChange({ cs: !cs, ww })}
        data-hint="Phân biệt hoa thường: PM khác pm"
        aria-label="Phân biệt hoa thường"
      >
        Aa
      </button>
      <button
        type="button"
        className={cn('sopt is-ww', ww && 'is-on')}
        aria-pressed={ww}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onChange({ cs, ww: !ww })}
        data-hint="Chỉ khớp nguyên từ: pm không khớp npm"
        aria-label="Chỉ khớp nguyên từ"
      >
        ab
      </button>
    </div>
  );
}
