import type { Opened } from './offline';

/** Hands the decrypted original to the browser's downloads. From there on it is an ordinary file. */
export function exportFile({ file, blob }: Pick<Opened, 'file' | 'blob'>) {
  const name = file.title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'tai-lieu';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.${file.ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
