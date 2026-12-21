import {
  Children,
  Fragment,
  forwardRef,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import './pick.css';

/*
 * Picker: a drop-in for <select> with Kaned's own list instead of the browser's.
 * Same props and children (<option>, <optgroup>), same onChange(e) with e.target.value, and a
 * forwarded ref to a real <select> kept in step, so forms, `required` and refs keep working.
 * The list is portalled and placed below the button (above when there is no room), so a
 * scrolling panel or a table never clips it. Keyboard: arrows, Home/End, Enter, Escape, typing.
 */

interface Opt {
  value: string;
  label: ReactNode;
  text: string;
  disabled: boolean;
  group?: string;
}

const textOf = (n: ReactNode): string =>
  n == null || typeof n === 'boolean' ? '' : typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(textOf).join('') : isValidElement(n) ? textOf((n.props as { children?: ReactNode }).children) : '';

function readOptions(children: ReactNode, group?: string, out: Opt[] = []): Opt[] {
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const el = c as ReactElement<{ children?: ReactNode; value?: string | number; disabled?: boolean; label?: string; hidden?: boolean }>;
    if (el.type === Fragment) readOptions(el.props.children, group, out);
    else if (el.type === 'optgroup') readOptions(el.props.children, el.props.label, out);
    else if (el.type === 'option' && !el.props.hidden) {
      const text = textOf(el.props.children);
      out.push({ value: String(el.props.value ?? text), label: el.props.children, text, disabled: Boolean(el.props.disabled), group });
    }
  });
  return out;
}

export type PickerProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'multiple' | 'size'> & {
  onChange?: (e: ChangeEvent<HTMLSelectElement>) => void;
};

export const Picker = forwardRef<HTMLSelectElement, PickerProps>(function Picker(
  { value, defaultValue, onChange, children, className, style, disabled, required, name, form, id, onFocus, onBlur, onKeyDown, autoFocus, title, ...aria },
  ref,
) {
  const options = useMemo(() => readOptions(children), [children]);
  const controlled = value !== undefined;
  const [inner, setInner] = useState(() => String(defaultValue ?? options.find((o) => !o.disabled)?.value ?? ''));
  const current = controlled ? String(value ?? '') : inner;
  const chosen = options.find((o) => o.value === current);
  const placeholder = !chosen || (chosen.value === '' && chosen.disabled);

  const native = useRef<HTMLSelectElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useImperativeHandle(ref, () => native.current!, []);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState<CSSProperties>({});

  const pick = (o: Opt) => {
    if (o.disabled) return;
    setOpen(false);
    button.current?.focus();
    if (o.value === current) return;
    const el = native.current;
    if (!controlled) setInner(o.value);
    if (el) {
      el.value = o.value;
      onChange?.({ target: el, currentTarget: el, type: 'change', nativeEvent: new Event('change'), bubbles: true, preventDefault() {}, stopPropagation() {}, persist() {}, isDefaultPrevented: () => false, isPropagationStopped: () => false } as unknown as ChangeEvent<HTMLSelectElement>);
    }
  };

  const place = useCallback(() => {
    const b = button.current?.getBoundingClientRect();
    if (!b) return;
    const below = window.innerHeight - b.bottom - 8;
    const above = b.top - 8;
    const want = Math.min(320, (list.current?.scrollHeight ?? 320) + 2);
    const up = below < Math.min(want, 200) && above > below;
    const maxHeight = Math.max(120, Math.min(320, up ? above - 6 : below - 6));
    const width = Math.max(b.width, 160);
    const left = Math.min(Math.max(8, b.left), window.innerWidth - width - 8);
    setPos(up ? { left, bottom: window.innerHeight - b.top + 6, minWidth: width, maxHeight } : { left, top: b.bottom + 6, minWidth: width, maxHeight });
  }, []);

  const openList = (at?: number) => {
    if (disabled) return;
    const i = at ?? options.findIndex((o) => o.value === current);
    setActive(i >= 0 ? i : options.findIndex((o) => !o.disabled));
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open) return;
    place();
    const onScroll = (e: Event) => {
      if (list.current && e.target instanceof Node && list.current.contains(e.target)) return;
      place();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open, place]);

  // Keep the highlighted row in view.
  useEffect(() => {
    if (open && active >= 0) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const typed = useRef({ text: '', at: 0 });
  const step = (from: number, dir: 1 | -1) => {
    for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (!options[i]!.disabled) return i;
    return from;
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    onKeyDown?.(e as unknown as KeyboardEvent<HTMLSelectElement>);
    if (e.defaultPrevented) return;
    const k = e.key;
    if (!open) {
      if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ') {
        e.preventDefault();
        openList();
      }
      return;
    }
    if (k === 'Escape' || k === 'Tab') {
      if (k === 'Escape') e.preventDefault();
      setOpen(false);
    } else if (k === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => step(a, 1));
    } else if (k === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => step(a, -1));
    } else if (k === 'Home' || k === 'End') {
      e.preventDefault();
      setActive(k === 'Home' ? step(-1, 1) : step(options.length, -1));
    } else if (k === 'Enter' || k === ' ') {
      e.preventDefault();
      const o = options[active];
      if (o) pick(o);
    } else if (k.length === 1 && /\S/.test(k)) {
      // Type to jump: letters typed within a moment add up ("k1" → "K18").
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + k.toLowerCase(), at: now };
      const i = options.findIndex((o) => !o.disabled && o.text.toLowerCase().startsWith(typed.current.text));
      if (i >= 0) setActive(i);
    }
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        id={id}
        className={cn(className, 'pk-btn', open && 'is-open', placeholder && 'is-placeholder')}
        style={style}
        disabled={disabled}
        title={title}
        autoFocus={autoFocus}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-invalid={aria['aria-invalid']}
        aria-label={aria['aria-label']}
        aria-labelledby={aria['aria-labelledby']}
        aria-describedby={aria['aria-describedby']}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKey}
        onFocus={onFocus as never}
        onBlur={onBlur as never}
      >
        <span className="pk-val">{chosen ? chosen.label : ''}</span>
        <ChevronDown className="pk-chev" aria-hidden />
      </button>
      {/* The real control, for forms, `required` and refs; out of sight and out of the tab order. */}
      <select ref={native} className="pk-native" tabIndex={-1} aria-hidden name={name} form={form} required={required} disabled={disabled} value={current} onChange={() => {}}>
        {children}
      </select>
      {open &&
        createPortal(
          <ul ref={list} id={listId} role="listbox" className="dd-list pk-list" style={pos} aria-label={aria['aria-label']}>
            {options.map((o, i) => (
              <Fragment key={`${o.group ?? ''}\u0000${o.value}\u0000${i}`}>
                {o.group && o.group !== options[i - 1]?.group && (
                  <li role="presentation">
                    <p className="dd-group">{o.group}</p>
                  </li>
                )}
                <li
                  role="option"
                  data-i={i}
                  aria-selected={o.value === current}
                  aria-disabled={o.disabled || undefined}
                  className={cn('dd-opt', i === active && 'is-active', o.disabled && 'is-disabled')}
                  onPointerMove={() => !o.disabled && setActive(i)}
                  onClick={() => pick(o)}
                >
                  <span>{o.label}</span>
                  {o.value === current && <Check className="ic ic-sm dd-check" aria-hidden />}
                </li>
              </Fragment>
            ))}
          </ul>,
          document.body,
        )}
    </>
  );
});
