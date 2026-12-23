import { Cutter, type SoundWindow } from './cutter';
import { RATE } from './features';

/** A file that cannot be used, with the words to show for it. */
export class SoundError extends Error {}

/** Files the browser may decode whole, in memory, when it cannot read them piece by piece. */
const WHOLE_MAX = 300 * 1024 * 1024;

export interface Sound {
  seconds: number;
  /** The sound at 16 kHz mono, window by window. */
  windows(): AsyncGenerator<SoundWindow>;
}

/** The browser's own resampler, at the quality it plays music with. */
async function to16k(pcm: Float32Array, rate: number): Promise<Float32Array> {
  if (rate === RATE) return pcm;
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.round((pcm.length * RATE) / rate)), RATE);
  const buf = ctx.createBuffer(1, pcm.length, rate);
  buf.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  return (await ctx.startRendering()).getChannelData(0).slice();
}
const ready = async (w: SoundWindow, rate: number): Promise<SoundWindow> => ({ ...w, pcm: w.pcm && (await to16k(w.pcm, rate)) });

/** All channels averaged into one. */
function mono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0]!;
  const out = new Float32Array(channels[0]!.length);
  for (const c of channels) for (let i = 0; i < out.length; i++) out[i] = out[i]! + c[i]! / channels.length;
  return out;
}

/** Older browsers: the whole file is decoded at once. */
async function openWhole(file: File): Promise<Sound> {
  if (file.size > WHOLE_MAX) throw new SoundError('Trình duyệt này không đọc được tệp lớn như vậy. Mở bằng Chrome, Edge hoặc Safari bản mới, hoặc xuất riêng phần tiếng thành .mp3.');
  // An audio context that never plays: it only decodes, and is not blocked by autoplay rules.
  const ctx = new OfflineAudioContext(1, 1, 44_100);
  const buf = await ctx.decodeAudioData(await file.arrayBuffer()).catch(() => null);
  if (!buf || !buf.length) throw new SoundError('Không đọc được tiếng trong tệp này. Tệp có thể bị hỏng, không có tiếng, hoặc dùng định dạng trình duyệt chưa hỗ trợ; thử xuất lại thành .mp4 hoặc .mp3.');
  return {
    seconds: buf.duration,
    async *windows() {
      const cutter = new Cutter(buf.sampleRate);
      const step = buf.sampleRate * 10;
      for (let at = 0; at < buf.length; at += step) {
        const chunk = mono(Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c).slice(at, at + step)));
        for (const w of cutter.push(chunk)) yield ready(w, buf.sampleRate);
      }
      for (const w of cutter.flush()) yield ready(w, buf.sampleRate);
    },
  };
}

/** Opens a video or sound file. It is read from disk a little at a time, so hours of video fit in memory. */
export async function openSound(file: File): Promise<Sound> {
  if (typeof AudioDecoder === 'undefined') return openWhole(file);
  const { ALL_FORMATS, AudioSampleSink, BlobSource, Input } = await import('mediabunny');
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  const track = await input.getPrimaryAudioTrack().catch(() => undefined);
  if (track === undefined) return openWhole(file);
  if (track === null) throw new SoundError('Video này không có tiếng, nên không có lời thoại để chuyển.');
  if (!(await track.canDecode().catch(() => false))) return openWhole(file);
  const seconds = await track.computeDuration();
  return {
    seconds,
    async *windows() {
      let cutter: Cutter | null = null;
      let rate = 0;
      let at = 0; // samples so far
      for await (const s of new AudioSampleSink(track).samples(0)) {
        const planes = Array.from({ length: s.numberOfChannels }, (_, planeIndex) => {
          const p = new Float32Array(s.numberOfFrames);
          s.copyTo(p, { planeIndex, format: 'f32-planar' });
          return p;
        });
        if (!cutter) {
          rate = s.sampleRate;
          cutter = new Cutter(rate);
        }
        // Holes in the track (or sound that starts after the picture) become silence, so times match the video.
        const hole = Math.round(s.timestamp * rate) - at;
        s.close();
        if (hole > rate * 0.05) {
          for (let left = hole; left > 0; left -= rate * 10) for (const w of cutter.push(new Float32Array(Math.min(left, rate * 10)))) yield ready(w, rate);
          at += hole;
        }
        const chunk = mono(planes);
        at += chunk.length;
        for (const w of cutter.push(chunk)) yield ready(w, rate);
      }
      if (cutter) for (const w of cutter.flush()) yield ready(w, rate);
    },
  };
}
