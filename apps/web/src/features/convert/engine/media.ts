import type { AudioCodec, ConversionAudioOptions, ConversionVideoOptions, Input, OutputFormat, VideoCodec } from 'mediabunny';
import { extOf, stemOf, type Can, type Options } from '../formats';
import { blobOf, breathe, ConvertError, stop, type Ctx, type Out } from './types';

/*
 * Video and sound, read and written piece by piece with the browser's own encoders. What does not need changing is
 * copied as it is, so MOV to MP4 or cutting a part takes seconds and loses nothing. MP3 comes with its own encoder.
 */

const load = async () => {
  const mb = await import('mediabunny');
  if (!(await mb.canEncodeAudio('mp3').catch(() => false))) (await import('@mediabunny/mp3-encoder')).registerMp3Encoder();
  return mb;
};
let lib: ReturnType<typeof load> | null = null;
const media = () => (lib ??= load().catch((e: unknown) => ((lib = null), Promise.reject(e))));

/** What this browser can write. */
export async function mediaCan(): Promise<Pick<Can, 'media' | 'h264' | 'vp9' | 'aac' | 'opus'>> {
  const no = { media: false, h264: false, vp9: false, aac: false, opus: false };
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') return no;
  const video = (codec: string) => VideoEncoder.isConfigSupported({ codec, width: 1280, height: 720, bitrate: 2_000_000, framerate: 30 }).then((s) => Boolean(s.supported), () => false);
  const sound = (codec: string) => (typeof AudioEncoder === 'undefined' ? Promise.resolve(false) : AudioEncoder.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 }).then((s) => Boolean(s.supported), () => false));
  const [h264, vp9, aac, opus] = await Promise.all([video('avc1.640028'), video('vp09.00.10.08'), sound('mp4a.40.2'), sound('opus')]);
  return { media: true, h264, vp9, aac, opus };
}

/** Length and picture size, for the settings. */
export async function probe(file: File): Promise<{ seconds: number; width?: number; height?: number } | null> {
  try {
    const { ALL_FORMATS, BlobSource, Input } = await media();
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
    const v = await input.getPrimaryVideoTrack();
    return { seconds: await input.computeDuration(), width: v ? await v.getDisplayWidth() : undefined, height: v ? await v.getDisplayHeight() : undefined };
  } catch {
    return null;
  }
}

type Sound = 'mp3' | 'm4a' | 'wav' | 'ogg';
type Kind = Sound | 'mp4' | 'webm';
const TYPE: Record<Kind, string> = { mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg' };
const CODEC: Record<Sound, AudioCodec> = { mp3: 'mp3', m4a: 'aac', wav: 'pcm-s16', ogg: 'opus' };

const span = (o: Options, seconds: number) => {
  const start = Math.max(0, o.start);
  const end = o.end > 0 ? Math.min(o.end, seconds) : seconds;
  if (start >= end) throw new ConvertError('Đoạn cần lấy chưa đúng: lúc bắt đầu phải trước lúc kết thúc.');
  return { start, end, whole: start < 0.05 && end > seconds - 0.05 };
};

const open = async (file: File) => {
  const mb = await media();
  const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) });
  if (!(await input.canRead().catch(() => false))) throw new ConvertError('Không đọc được tệp này. Tệp có thể bị hỏng, hoặc dùng kiểu nén trình duyệt chưa hỗ trợ.');
  return { mb, input };
};

/** Older browsers (Safari before 26) cannot read sound piece by piece: it is decoded whole, then written. */
async function soundWhole(file: File, kind: 'mp3' | 'wav', o: Options, ctx: Ctx, name: string): Promise<Out[]> {
  const mb = await media();
  const buf = await new OfflineAudioContext(2, 1, 44_100).decodeAudioData(await file.arrayBuffer()).catch(() => null);
  if (!buf) throw new ConvertError('Không đọc được tiếng trong tệp này. Thử Chrome hoặc Edge bản mới.');
  const { start, end } = span(o, buf.duration);
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: kind === 'mp3' ? new mb.Mp3OutputFormat() : new mb.WavOutputFormat(), target });
  const src = new mb.AudioBufferSource(kind === 'mp3' ? { codec: 'mp3', bitrate: o.kbps * 1000 } : { codec: 'pcm-s16' });
  output.addAudioTrack(src);
  await output.start();
  const from = Math.floor(start * buf.sampleRate);
  const to = Math.min(buf.length, Math.ceil(end * buf.sampleRate));
  const step = buf.sampleRate * 5;
  for (let at = from; at < to; at += step) {
    stop(ctx.signal);
    const n = Math.min(step, to - at);
    const part = new AudioBuffer({ length: n, numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate });
    for (let c = 0; c < buf.numberOfChannels; c++) part.copyToChannel(buf.getChannelData(c).slice(at, at + n) as Float32Array<ArrayBuffer>, c);
    await src.add(part);
    ctx.progress((at - from) / (to - from));
    await breathe();
  }
  await output.finalize();
  return [{ name: `${name}.${kind}`, blob: blobOf(new Uint8Array(target.buffer!), TYPE[kind]) }];
}

export async function toSound(file: File, kind: Sound, o: Options, ctx: Ctx, name = stemOf(file.name)): Promise<Out[]> {
  if (typeof AudioDecoder === 'undefined' && (kind === 'mp3' || kind === 'wav')) return soundWhole(file, kind, o, ctx, name);
  const { input } = await open(file);
  const track = await input.getPrimaryAudioTrack();
  if (!track) throw new ConvertError('Tệp này không có tiếng.');
  const same = (await track.getCodec()) === CODEC[kind];
  const lossless = kind === 'wav';
  // Copying keeps the sound untouched, but then the chosen quality would not count.
  const audio: ConversionAudioOptions = { codec: CODEC[kind], ...(lossless ? {} : { bitrate: o.kbps * 1000 }), ...(o.kbps <= 64 && !lossless ? { numberOfChannels: 1 } : {}), forceTranscode: !(same && lossless) };
  return run(file, input, kind, { video: { discard: true }, audio }, o, ctx, name);
}

export async function toVideo(file: File, kind: 'mp4' | 'webm', o: Options, ctx: Ctx, extra: { name?: string; mute?: boolean; copy?: boolean } = {}): Promise<Out[]> {
  const { mb, input } = await open(file);
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new ConvertError('Tệp này không có hình.');
  const can = await mediaCan();
  const codec = await track.getCodec();
  const height = await track.getDisplayHeight();
  const video: ConversionVideoOptions = {};
  // Phones and older Windows play H.264 everywhere; HEVC from an iPhone they often do not.
  const wants: VideoCodec | null = kind === 'webm' ? (codec === 'vp9' || codec === 'vp8' || codec === 'av1' ? null : 'vp9') : codec === 'avc' || !can.h264 ? null : 'avc';
  if (!extra.copy) {
    if (wants) video.codec = wants;
    if (o.height && height > o.height) video.height = o.height;
    if (o.look !== 'keep') {
      video.quality = new mb.Quality(o.look === 'high' ? 'high' : o.look === 'low' ? 'low' : 'medium');
      video.codec ??= kind === 'webm' ? 'vp9' : can.h264 ? 'avc' : 'vp9';
      video.forceTranscode = true;
    }
  }
  const audio: ConversionAudioOptions = extra.mute ? { discard: true } : {};
  return run(file, input, kind, { video, audio }, o, ctx, extra.name ?? stemOf(file.name));
}

async function run(file: File, input: Input, kind: Kind, how: { video: ConversionVideoOptions; audio: ConversionAudioOptions }, o: Options, ctx: Ctx, name: string): Promise<Out[]> {
  const mb = await media();
  const formats: Record<Kind, () => OutputFormat> = {
    mp4: () => new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
    m4a: () => new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
    webm: () => new mb.WebMOutputFormat(),
    mp3: () => new mb.Mp3OutputFormat(),
    wav: () => new mb.WavOutputFormat(),
    ogg: () => new mb.OggOutputFormat(),
  };
  const seconds = await input.computeDuration();
  const part = span(o, seconds);
  const target = new mb.BufferTarget();
  const job = await mb.Conversion.init({ input, output: new mb.Output({ format: formats[kind](), target }), tracks: 'primary', video: how.video, audio: how.audio, ...(part.whole ? {} : { trim: { start: part.start, end: part.end } }), showWarnings: false });
  const lost = job.discardedTracks.find((t) => t.reason !== 'discarded_by_user' && t.reason !== 'max_track_count_of_type_reached');
  if (!job.isValid || lost) {
    const what = lost?.track.type === 'audio' ? 'tiếng' : 'hình';
    throw new ConvertError(lost?.reason === 'no_encodable_target_codec' ? `Trình duyệt này chưa ghi được ${what} dạng .${kind}. Thử Chrome hoặc Edge bản mới, hoặc chọn định dạng khác.` : `Trình duyệt này không giải mã được ${what} trong tệp. Thử Chrome hoặc Edge bản mới.`);
  }
  job.onProgress = (p) => ctx.progress(p);
  const cancel = () => void job.cancel();
  ctx.signal.addEventListener('abort', cancel, { once: true });
  try {
    await job.execute();
  } catch (e) {
    stop(ctx.signal);
    throw e instanceof Error && /memory|allocation/i.test(e.message) ? new ConvertError('Tệp quá lớn so với bộ nhớ của máy này. Thử lấy một đoạn ngắn hơn hoặc giảm cỡ hình.') : e;
  } finally {
    ctx.signal.removeEventListener('abort', cancel);
  }
  stop(ctx.signal);
  return [{ name: `${name}.${kind}`, blob: blobOf(new Uint8Array(target.buffer!), TYPE[kind]) }];
}

/** The file's own kind when it can be written here, for cuts. */
export async function cutMedia(file: File, o: Options, ctx: Ctx, family: 'video' | 'audio'): Promise<Out[]> {
  const name = `${stemOf(file.name)}-doan`;
  const ext = extOf(file.name);
  if (family === 'video') return toVideo(file, ext === 'webm' || ext === 'mkv' ? 'webm' : 'mp4', { ...o, look: 'keep', height: 0 }, ctx, { name, copy: ext !== 'mkv' });
  const kind: Sound = ext === 'wav' ? 'wav' : /^(m4a|aac)$/.test(ext) && (await mediaCan()).aac ? 'm4a' : /^(ogg|oga|opus|weba)$/.test(ext) && (await mediaCan()).opus ? 'ogg' : 'mp3';
  return toSound(file, kind, { ...o, kbps: 192 }, ctx, name);
}

const GIF_MAX = 15;
export async function videoToGif(file: File, o: Options, ctx: Ctx): Promise<Out[]> {
  const { mb, input } = await open(file);
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new ConvertError('Tệp này không có hình.');
  if (!(await track.canDecode())) throw new ConvertError('Trình duyệt này không giải mã được hình trong tệp. Thử Chrome hoặc Edge bản mới.');
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc');
  const { start, end } = span(o, await input.computeDuration());
  const long = Math.min(end - start, GIF_MAX);
  const W = await track.getDisplayWidth();
  const H = await track.getDisplayHeight();
  const w = Math.min(o.gifWidth, W);
  const h = Math.max(1, Math.round((H * w) / W));
  const sink = new mb.CanvasSink(track, { width: w, height: h, fit: 'fill', poolSize: 2 });
  const fps = o.gifFps;
  const n = Math.max(1, Math.round(long * fps));
  const gif = GIFEncoder();
  const first = await track.getFirstTimestamp();
  let i = 0;
  for await (const f of sink.canvasesAtTimestamps(Array.from({ length: n }, (_, k) => Math.max(first, start + k / fps)))) {
    stop(ctx.signal);
    i++;
    if (!f) continue;
    const px = (f.canvas.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, w, h).data;
    const palette = quantize(px, 256);
    gif.writeFrame(applyPalette(px, palette), w, h, { palette, delay: Math.round(1000 / fps) });
    ctx.progress(i / n);
    if (i % 4 === 0) await breathe();
  }
  gif.finish();
  return [{ name: `${stemOf(file.name)}.gif`, blob: blobOf(gif.bytes(), 'image/gif') }];
}
