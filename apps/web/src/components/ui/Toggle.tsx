import { cn } from '@/lib/cn';

export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={cn('tgl', on && 'is-on')} disabled={disabled} onClick={() => onChange(!on)}>
      <span className="tgl-track">
        <span className="tgl-knob" />
      </span>
      <span className="tgl-text">{on ? 'Bật' : 'Tắt'}</span>
    </button>
  );
}
