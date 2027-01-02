import { useEffect, useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Modal } from './Modal';

/**
 * The two questions a page asks most, in Kaned's own window. The browser's prompt(), confirm() and alert() are not
 * used anywhere on the site (test/noBrowserDialogs.test.ts checks it).
 */

/** Asks for one short line, such as a name. Enter sends it; the text there now comes selected, ready to be typed over. */
export function AskText({
  open,
  onClose,
  title,
  description,
  label,
  value,
  placeholder,
  maxLength = 60,
  action = 'Lưu',
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  label: string;
  value: string;
  placeholder?: string;
  maxLength?: number;
  action?: string;
  onSubmit: (text: string) => void;
}) {
  const id = useId();
  const [text, setText] = useState(value);
  useEffect(() => {
    if (open) setText(value);
    // Only when it opens: what is typed is not replaced under the writer's hands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const clean = text.trim();
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={title}
      description={description}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Huỷ
          </button>
          <button type="submit" form={`${id}-f`} className="btn btn-primary" disabled={!clean}>
            {action}
          </button>
        </>
      }
    >
      <form
        id={`${id}-f`}
        className="field"
        onSubmit={(e) => {
          e.preventDefault();
          if (!clean) return;
          if (clean !== value) onSubmit(clean);
          onClose();
        }}
      >
        <label className="label" htmlFor={id}>
          {label}
        </label>
        <input id={id} className="input" value={text} placeholder={placeholder} maxLength={maxLength} autoComplete="off" spellCheck={false} data-autofocus onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} />
      </form>
    </Modal>
  );
}

/** Asks before something that cannot be undone. */
export function AskSure({
  open,
  onClose,
  title,
  description,
  action,
  keep = 'Huỷ',
  busy = false,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: ReactNode;
  action: string;
  keep?: string;
  busy?: boolean;
  onConfirm: () => void;
}) {
  const close = () => !busy && onClose();
  return (
    <Modal
      open={open}
      onClose={close}
      size="sm"
      title={title}
      description={description}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={close} disabled={busy} data-autofocus>
            {keep}
          </button>
          <button type="button" className={cn('btn btn-danger', busy && 'is-loading')} onClick={onConfirm} disabled={busy}>
            {action}
          </button>
        </>
      }
    />
  );
}
