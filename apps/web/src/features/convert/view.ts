/** Kinds a browser tab can show by itself. */
export const VIEW = /^(pdf|jpe?g|png|webp|gif|svg|txt|mp4|webm|mp3|m4a|wav|ogg)$/;

export function openFile(f: Blob) {
  const url = URL.createObjectURL(f);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Phones hand files to other apps instead of a download folder. */
export const canShare = (f: File) => {
  try {
    return matchMedia('(pointer: coarse)').matches && Boolean(navigator.canShare?.({ files: [f] }));
  } catch {
    return false;
  }
};
