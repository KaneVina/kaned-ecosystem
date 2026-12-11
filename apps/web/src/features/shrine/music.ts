import { useCallback, useEffect, useRef, useState } from 'react';

/** The offering's music: the first nine seconds of this video, over and over. */
export const MUSIC_VIDEO = 'NlSOZdQqtys';
const LOOP_AT = 9;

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
 * A small YouTube player that plays the first nine seconds of the music on a loop. The player
 * is built as soon as the page opens (cued, silent) so that `start` can play it at once. It
 * pauses while the tab is hidden and stops for good when the page closes.
 */
export function useShrineMusic(host: React.RefObject<HTMLDivElement | null>) {
  const player = useRef<YTPlayer | null>(null);
  const ready = useRef(false);
  const wanted = useRef(false);
  const muted = useRef(false);
  const [state, setState] = useState<MusicState>('off');

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let gone = false;
    const mount = document.createElement('div');
    el.appendChild(mount);
    loadApi()
      .then((YT) => {
        if (gone) return;
        player.current = new YT.Player(mount, {
          videoId: MUSIC_VIDEO,
          width: '100%',
          height: '100%',
          playerVars: { playsinline: 1, rel: 0, modestbranding: 1, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3 },
          events: {
            onReady: () => {
              ready.current = true;
              const frame = el.querySelector('iframe');
              frame?.setAttribute('allow', 'autoplay; encrypted-media');
              frame?.setAttribute('title', 'Nhạc dâng hương');
              if (wanted.current && !muted.current) {
                player.current?.seekTo(0, true);
                player.current?.playVideo();
              }
            },
            onStateChange: (e: { data: number }) => {
              if (e.data === 1) setState('playing');
              else if (e.data === 2 && wanted.current && !muted.current && !document.hidden) setState('blocked');
              else if (e.data === 0 && wanted.current) {
                player.current?.seekTo(0, true);
                player.current?.playVideo();
              }
            },
            onError: () => setState('failed'),
          },
        });
      })
      .catch(() => !gone && setState('failed'));

    // keep to the first nine seconds
    const poll = window.setInterval(() => {
      const p = player.current;
      if (!p || !ready.current || !wanted.current) return;
      try {
        if (p.getCurrentTime() >= LOOP_AT) p.seekTo(0, true);
      } catch {
        /* the player is between states */
      }
    }, 150);

    const onVis = () => {
      const p = player.current;
      if (!p || !ready.current || !wanted.current || muted.current) return;
      if (document.hidden) p.pauseVideo();
      else p.playVideo();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      gone = true;
      window.clearInterval(poll);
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
  }, [host]);

  /** Begin the loop from the top. */
  const start = useCallback(() => {
    wanted.current = true;
    muted.current = false;
    setState((s) => (s === 'failed' ? s : 'loading'));
    if (ready.current && player.current) {
      player.current.seekTo(0, true);
      player.current.playVideo();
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
