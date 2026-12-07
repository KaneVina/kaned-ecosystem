import { useEffect, useRef, useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { copyText } from '@/lib/share';
import { useToast } from '@/providers/ToastProvider';

/** Icon-only share: the native share sheet where there is one, else the link is copied. Never triggers the card around it. */
export function ShareButton({ url, title, size = 'md', className }: { url: string; title: string; size?: 'sm' | 'md'; className?: string }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
        // Any other failure: fall back to copying.
      }
    }
    if (await copyText(url)) {
      setDone(true);
      toast.success('Đã sao chép liên kết');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setDone(false), 1800);
    } else {
      toast.error('Không thể sao chép liên kết');
    }
  };

  return (
    <button
      type="button"
      className={cn('share-btn', `is-${size}`, done && 'is-done', className)}
      onClick={onClick}
      onKeyDown={(e) => e.stopPropagation()}
      aria-label="Chia sẻ"
      title={done ? 'Đã sao chép liên kết' : 'Chia sẻ'}
    >
      <span className="share-ic" key={done ? 'ok' : 'share'}>
        {done ? <Check className="ic ic-sm" aria-hidden /> : <Share2 className="ic ic-sm" aria-hidden />}
      </span>
    </button>
  );
}
