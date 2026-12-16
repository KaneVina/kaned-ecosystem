import { useCallback, useEffect, useRef, useState } from 'react';

/** The offering's music: this video, the whole song, over and over. */
export const MUSIC_VIDEO = 'NlSOZdQqtys';
/** The temple's music before anyone offers incense. */
export const AMBIENT_VIDEO = '4l4WPHGT7cc';
/** Both songs open with about three seconds of silence: every play and every loop starts after it. */
const START_AT = 3;
const PLAYING = 1;
const BUFFERING = 3;

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(s: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getPlayerState(): number;
  destroy(): void;
}
interface YTNamespace {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;
function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      if (window.YT) resolve(window.YT);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      apiPromise = null;
      reject(new Error('youtube'));
    };
    document.head.appendChild(s);
  });
  return apiPromise;
}

export type MusicState = 'off' | 'loading' | 'playing' | 'paused' | 'blocked' | 'failed';

/**
 * A hidden YouTube player that plays the whole song on a loop. It is built as soon as the page
 * opens (cued, silent) so that `start` can play it at once. It pauses while the tab is hidden
 * and stops for good when the page closes.
 */
export function useShrineMusic(host: React.RefObject<HTMLDivElement | null>, video = MUSIC_VIDEO, title = 'Nhạc dâng hương') {
  const player = useRef<YTPlayer | null>(null);
  const ready = useRef(false);
  const wanted = useRef(false);
  const muted = useRef(false);
  const [state, setState] = useState<MusicState>('off');

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let gone = false;
    // our own iframe, so it carries allow="autoplay" from the first load; set later it is ignored
    const mount = document.createElement('iframe');
    mount.title = title;
    mount.allow = 'autoplay; encrypted-media';
    mount.src = `https://www.youtube.com/embed/${video}?enablejsapi=1&playsinline=1&controls=0&rel=0&disablekb=1&fs=0&iv_load_policy=3&start=${START_AT}&origin=${encodeURIComponent(location.origin)}`;
    el.appendChild(mount);
    loadApi()
      .then((YT) => {
        if (gone) return;
        player.current = new YT.Player(mount, {
          events: {
            onReady: () => {
              ready.current = true;
              if (wanted.current && !muted.current) {
                player.current?.seekTo(START_AT, true);
                player.current?.playVideo();
              }
            },
            onStateChange: (e: { data: number }) => {
              if (e.data === 1) setState('playing');
              else if (e.data === 2 && wanted.current && !muted.current && !document.hidden) setState('blocked');
              else if (e.data === 0 && wanted.current) {
                player.current?.seekTo(START_AT, true);
                player.current?.playVideo();
              }
            },
            onError: () => setState('failed'),
          },
        });
      })
      .catch(() => !gone && setState('failed'));

    const onVis = () => {
      const p = player.current;
      if (!p || !ready.current || !wanted.current || muted.current) return;
      if (document.hidden) p.pauseVideo();
      else p.playVideo();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', onVis);
      try {
        player.current?.destroy();
      } catch {
        /* already gone */
      }
      player.current = null;
      ready.current = false;
      mount.remove();
    };
  }, [host, video, title]);

  /**
   * Begin the loop from the top (after the silent opening). With `fromTop` false it only makes sure the song is
   * playing: one already playing goes on undisturbed, one held back by the browser resumes where it is.
   */
  const start = useCallback((fromTop = true) => {
    const p = player.current;
    if (!fromTop && wanted.current && ready.current && p) {
      const now = p.getPlayerState();
      if (now === PLAYING || now === BUFFERING) return;
      if (p.getCurrentTime() < START_AT) p.seekTo(START_AT, true);
      muted.current = false;
      p.playVideo();
      return;
    }
    wanted.current = true;
    muted.current = false;
    setState((s) => (s === 'failed' ? s : 'loading'));
    if (ready.current && p) {
      p.seekTo(START_AT, true);
      p.playVideo();
    }
    // a browser that refuses to play without a tap shows the play button instead
    window.setTimeout(() => {
      const p = player.current;
      if (wanted.current && !muted.current && (!p || !ready.current || p.getPlayerState() !== 1)) {
        setState((s) => (s === 'playing' || s === 'failed' ? s : 'blocked'));
      }
    }, 2500);
  }, []);

  const toggle = useCallback(() => {
    const p = player.current;
    if (!p || !ready.current) return;
    if (state === 'playing') {
      muted.current = true;
      p.pauseVideo();
      setState('paused');
    } else {
      wanted.current = true;
      muted.current = false;
      p.playVideo();
    }
  }, [state]);

  const stop = useCallback(() => {
    wanted.current = false;
    try {
      player.current?.pauseVideo();
    } catch {
      /* not ready */
    }
    setState('off');
  }, []);

  return { state, start, toggle, stop };
}
