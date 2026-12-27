import { useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/providers/ToastProvider';
import { offline, useOffline } from './offline';
import { PASS_MIN, VaultError } from './vault/crypto';
import { problem } from './wording';
import './offline.css';

/** Asks for the vault's passphrase. `onOpen` throws when it is wrong. */
export function UnlockForm({ onOpen, note }: { onOpen: (pass: string) => Promise<unknown>; note?: string }) {
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="ofl-unlock"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!pass) return setError('Nhập mật khẩu kho.');
        setBusy(true);
        setError('');
        try {
          await onOpen(pass);
        } catch (err) {
          setError(problem(err));
          setBusy(false);
        }
      }}
    >
      <span className="ofl-lock" aria-hidden>
        <LockKeyhole className="ic ic-lg" />
      </span>
      <h2 className="t-h3">Kho ngoại tuyến đang khoá</h2>
      {note && <p className="t-small">{note}</p>}
      <Field label="Mật khẩu kho" htmlFor="ofl-pass" error={error}>
        <Input id="ofl-pass" type="password" autoComplete="off" autoFocus value={pass} onChange={(e) => setPass(e.target.value)} />
      </Field>
      <Button type="submit" block loading={busy}>
        Mở khoá
      </Button>
    </form>
  );
}

/** Sets, changes or removes the vault's passphrase. */
export function PassModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { mode } = useOffline();
  const has = mode === 'pass';
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; again?: string }>({});
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);

  const close = () => {
    setCurrent('');
    setNext('');
    setAgain('');
    setErrors({});
    onClose();
  };
  const run = async (what: 'save' | 'remove') => {
    const found: typeof errors = {};
    if (has && !current) found.current = 'Nhập mật khẩu kho hiện tại.';
    if (what === 'save') {
      if ([...next.normalize('NFKC')].length < PASS_MIN) found.next = `Cần ít nhất ${PASS_MIN} ký tự.`;
      else if (again !== next) found.again = 'Hai mật khẩu chưa khớp.';
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(what);
    try {
      await offline.setPass(has ? current : undefined, what === 'save' ? next : null);
      toast.success(what === 'remove' ? 'Đã bỏ mật khẩu kho' : has ? 'Đã đổi mật khẩu kho' : 'Đã đặt mật khẩu kho');
      close();
    } catch (e) {
      if (e instanceof VaultError && e.code === 'WRONG_PASS') setErrors({ current: e.message });
      else toast.error('Chưa lưu được', problem(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={has ? 'Đổi mật khẩu kho' : 'Đặt mật khẩu kho'}
      description="Kaned không lưu mật khẩu này. Nếu quên, bạn phải xoá kho và tải lại tài liệu."
      footer={
        <>
          {has && (
            <Button variant="danger" loading={busy === 'remove'} disabled={Boolean(busy)} onClick={() => void run('remove')} className="ofl-left">
              Bỏ mật khẩu
            </Button>
          )}
          <Button variant="ghost" onClick={close}>
            Huỷ
          </Button>
          <Button type="submit" form="ofl-pass-form" loading={busy === 'save'} disabled={Boolean(busy)}>
            {has ? 'Đổi mật khẩu' : 'Đặt mật khẩu'}
          </Button>
        </>
      }
    >
      <form
        id="ofl-pass-form"
        className="stack-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void run('save');
        }}
      >
        {has && (
          <Field label="Mật khẩu kho hiện tại" required htmlFor="ofl-cur" error={errors.current}>
            <Input id="ofl-cur" type="password" autoComplete="off" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
        )}
        <Field label="Mật khẩu kho mới" required htmlFor="ofl-new" error={errors.next} hint={errors.next ? undefined : `Ít nhất ${PASS_MIN} ký tự. Một câu dài dễ nhớ thì tốt hơn vài ký tự lạ.`}>
          <Input id="ofl-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label="Nhập lại" required htmlFor="ofl-again" error={errors.again}>
          <Input id="ofl-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}
