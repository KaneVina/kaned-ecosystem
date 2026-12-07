import { useEffect, useRef, useState, type RefObject } from 'react';
import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useAmbient } from '@/lib/ambientPref';

/** On/off switch for the light around a video. */
export function AmbientToggle({ className }: { className?: string }) {
  const [on, set] = useAmbient();
  return (
    <button type="button" className={cn('amb-toggle', on && 'is-on', className)} aria-pressed={on} onClick={() => set(!on)} title="Ánh sáng nền quanh video">
      <Sparkles className="ic ic-xs" />
      Ánh sáng nền
    </button>
  );
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * For a player we cannot read (a YouTube frame lives on another site): the video's own preview pictures,
 * blurred and slowly crossfaded, give a light that follows the colours of the video without touching the player.
 */
export function ImageGlow({ srcs }: { srcs: string[] }) {
  const [at, setAt] = useState(0);
  const [bad, setBad] = useState<Record<number, boolean>>({});
  const live = srcs.map((s, i) => [s, i] as const).filter(([, i]) => !bad[i]);
  useEffect(() => {
    if (reduced() || live.length < 2) return;
    let t = 0;
    const tick = () => {
      if (!document.hidden) setAt((n) => n + 1);
      t = window.setTimeout(tick, 5500);
    };
    t = window.setTimeout(tick, 5500);
    return () => window.clearTimeout(t);
  }, [live.length]);
  if (!live.length) return null;
  const shown = live[at % live.length]![1];
  return (
    <div className="amb-glow" aria-hidden="true">
      {srcs.map((s, i) => (
        <img key={s} src={s} alt="" decoding="async" referrerPolicy="no-referrer" className={cn(i === shown && 'is-on')} onError={() => setBad((b) => ({ ...b, [i]: true }))} />
      ))}
    </div>
  );
}

/**
 * For a <video> we do own: a tiny copy of the current frame (30 by 17 pixels) is redrawn a few times a second
 * and blurred behind the player, so the light changes with the picture. Paused, hidden or off screen: it rests.
 */
export function VideoGlow({ video }: { video: RefObject<HTMLVideoElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const v = video.current;
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!v || !c || !ctx) return;
    let visible = true;
    let last = 0;
    let raf = 0;
    const paint = () => {
      try {
        ctx.drawImage(v, 0, 0, c.width, c.height);
      } catch {
        /* a frame that cannot be read yet */
      }
    };
    const loop = (t: number) => {
      raf = 0;
      if (!visible || document.hidden || v.paused || v.ended) return;
      if (t - last > 110) {
        last = t;
        paint();
      }
      raf = requestAnimationFrame(loop);
    };
    const wake = () => {
      paint();
      if (!raf && !reduced()) raf = requestAnimationFrame(loop);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting);
      if (visible) wake();
    });
    io.observe(v);
    const evs = ['play', 'playing', 'seeked', 'loadeddata', 'timeupdate'] as const;
    // While paused the picture still follows a seek; while playing the loop does the work.
    const on = (e: Event) => (e.type === 'timeupdate' ? (v.paused ? paint() : undefined) : wake());
    evs.forEach((n) => v.addEventListener(n, on));
    document.addEventListener('visibilitychange', wake);
    if (v.readyState >= 2) wake();
    return () => {
      io.disconnect();
      evs.forEach((n) => v.removeEventListener(n, on));
      document.removeEventListener('visibilitychange', wake);
      cancelAnimationFrame(raf);
    };
  }, [video]);
  return <canvas ref={canvas} className="amb-canvas" width={32} height={18} aria-hidden="true" />;
}

/** A video file with the light around it that follows its picture. */
export function AmbientVideo({
  src,
  poster,
  protect,
  toggle,
  onReady,
  onFail,
}: {
  src: string;
  poster?: string;
  /** Internal files: no download button, no picture-in-picture, no right-click menu. */
  protect?: boolean;
  /** Show the on/off switch above the video (viewers with a header put it there instead). */
  toggle?: boolean;
  onReady?: () => void;
  onFail?: () => void;
}) {
  const [ambient] = useAmbient();
  const ref = useRef<HTMLVideoElement>(null);
  /** Width over height once known: a tall (portrait) video is sized by the screen's height, not the page's width. */
  const [ratio, setRatio] = useState<number | null>(null);
  const portrait = ratio !== null && ratio < 1.2;
  return (
    <div className={cn('amb-video', ambient && 'is-ambient')}>
      {toggle && <AmbientToggle className="amb-video-toggle" />}
      <div className="amb-video-box">
        <div className={cn('amb-video-fit', portrait && 'is-portrait')} style={portrait ? ({ '--ar': String(ratio) } as React.CSSProperties) : undefined}>
          {ambient && <VideoGlow video={ref} />}
          <video
            ref={ref}
            src={src}
            poster={poster}
            controls
            playsInline
            preload="metadata"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth && v.videoHeight) setRatio(v.videoWidth / v.videoHeight);
            }}
            onLoadedData={onReady}
            onError={onFail}
            {...(protect ? { controlsList: 'nodownload noremoteplayback', disablePictureInPicture: true, onContextMenu: (e: React.MouseEvent) => e.preventDefault() } : {})}
          />
        </div>
      </div>
    </div>
  );
}
