import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ToastTone = 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
  /** A button on the toast, e.g. "Hoàn tác". Pressing it closes the toast. */
  action?: { label: string; onClick: () => void };
  /** How long it stays, in ms (default 4.2 s, errors 6.5 s). */
  duration?: number;
  leaving?: boolean;
}

interface ToastContextValue {
  /** Shows a toast and returns its id, which `dismiss` accepts. */
  toast: (input: Omit<Toast, 'id'>) => number;
  dismiss: (id: number) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let nextId = 1;

const ICON: Record<ToastTone, typeof Info> = { success: CircleCheck, error: CircleAlert, info: Info };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Play the leave animation, then remove.
  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 220);
  }, []);

  const toast = useCallback(
    (input: Omit<Toast, 'id'>) => {
      const id = nextId++;
      setToasts((list) => [...list.slice(-2), { ...input, id }]);
      window.setTimeout(() => dismiss(id), input.duration ?? (input.tone === 'error' ? 6500 : 4200));
      return id;
    },
    [dismiss],
  );

  // A library (the whiteboard's) may still call alert(): said in a toast, never in the browser's box.
  useEffect(() => {
    const own = window.alert;
    window.alert = (m?: unknown) => void toast({ tone: 'info', title: String(m ?? '') });
    return () => {
      window.alert = own;
    };
  }, [toast]);

  const value = useMemo<ToastContextValue>(
    () => ({
      toast,
      dismiss,
      success: (title, description) => toast({ tone: 'success', title, description }),
      error: (title, description) => toast({ tone: 'error', title, description }),
      info: (title, description) => toast({ tone: 'info', title, description }),
    }),
    [toast, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {createPortal(
        <div className="toast-region" aria-live="polite">
          {toasts.map((t) => {
            const Icon = ICON[t.tone];
            return (
              <div key={t.id} className={cn('toast', `toast-${t.tone}`, t.leaving && 'leaving')} role={t.tone === 'error' ? 'alert' : 'status'}>
                <span className="toast-ic">
                  <Icon className="ic" />
                </span>
                <div className="toast-body">
                  <p className="toast-title">{t.title}</p>
                  {t.description && <p className="toast-text">{t.description}</p>}
                </div>
                {t.action && (
                  <button
                    type="button"
                    className="toast-action"
                    onClick={() => {
                      t.action!.onClick();
                      dismiss(t.id);
                    }}
                  >
                    {t.action.label}
                  </button>
                )}
                <button type="button" className="toast-close" onClick={() => dismiss(t.id)} aria-label="Đóng thông báo">
                  <X className="ic ic-sm" />
                </button>
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside <ToastProvider>');
  return context;
}
