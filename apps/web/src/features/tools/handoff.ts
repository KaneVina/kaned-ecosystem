import { useEffect } from 'react';

/*
 * Files on their way from one tool to another: the converter hands photos to "Chuyển đổi ảnh", a video to "Video
 * thành lời thoại", and the PDF tool gets PDFs back. They stay in this tab's memory and are taken once.
 */
let parcel: { to: string; files: File[] } | null = null;

export function sendFiles(to: string, files: File[]) {
  parcel = { to, files };
}
/** Calls `take` with the files sent to this page, if any. */
export function useSentFiles(path: string, take: (files: File[]) => void) {
  useEffect(() => {
    if (parcel?.to !== path) return;
    const { files } = parcel;
    parcel = null;
    take(files);
    // Only once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
