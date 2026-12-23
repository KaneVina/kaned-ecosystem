import { useCallback, useState } from 'react';

const KEY = 'kaned.transcript.times';
/** Whether transcripts show the time of each line; remembered in this browser. */
export function useTimes(): [boolean, (v: boolean) => void] {
  const [times, setTimes] = useState(readTimes);
  const change = useCallback((v: boolean) => {
    setTimes(v);
    try {
      localStorage.setItem(KEY, v ? '1' : '0');
    } catch {
      /* private window: it lasts until the page is closed */
    }
  }, []);
  return [times, change];
}
export function readTimes() {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

/** "còn 23 giờ 40 phút", "còn 12 phút". */
export function timeLeft(expiresAt: string, now = Date.now()) {
  const m = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 60_000));
  const h = Math.floor(m / 60);
  return h ? `còn ${h} giờ${m % 60 ? ` ${m % 60} phút` : ''}` : `còn ${m} phút`;
}
