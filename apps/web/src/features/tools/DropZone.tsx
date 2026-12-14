import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Upload } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Drop, pick or paste files. Files stay in the browser: nothing is uploaded.
 * `paste` also takes images pasted anywhere on the page (Ctrl+V).
 */
export function DropZone({ accept, multiple = true, onFiles, title, hint, paste, children }: { accept: string; multiple?: boolean; onFiles: (files: File[]) => void; title: ReactNode; hint?: ReactNode; paste?: boolean; children?: ReactNode }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!paste) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) {
        e.preventDefault();
        onFiles(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [paste, onFiles]);
  return (
    <div
      className={cn('bt-drop', over && 'is-over')}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const files = [...e.dataTransfer.files];
        if (files.length) onFiles(files);
      }}
    >
      <Upload className="ic" aria-hidden />
      <div>
        <label htmlFor={id} className="bt-drop-title">
          {title}
        </label>
        {hint && <p>{hint}</p>}
      </div>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => input.current?.click()}>
        Chọn tệp
      </button>
      <input
        ref={input}
        id={id}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
      {children}
    </div>
  );
}

/** Save a Blob as a file. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const fmtMB = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
