import { unzipSync, zip, type AsyncZippable } from 'fflate';
import { extOf, familyOf, fmtSize, stemOf, uniqueNames, type Can, type Family, type Options, type TargetId } from '../formats';
import { blobOf, ConvertError, inert, MIME, stop, type Ctx, type Out } from './types';

export type { Out } from './types';
export { ConvertError } from './types';

/** Everything the browser can write, looked up once. */
let can: Promise<Can> | null = null;
export const whatCan = () =>
  (can ??= (async () => {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const webp = c.toDataURL('image/webp').startsWith('data:image/webp');
    const { mediaCan } = await import('./media');
    return { webp, ...(await mediaCan()) };
  })());

const one = (name: string, ext: string, data: Uint8Array | string, type: string): Out[] => [{ name: `${stemOf(name)}.${ext}`, blob: blobOf(data, type) }];

/** A written document as HTML, whichever family it comes from. */
async function toHtml(file: File, family: Family): Promise<HTMLElement> {
  if (family === 'word') return (await import('./text')).readWord(file);
  if (family === 'slide') return (await import('./slide')).readSlides(file);
  if (family === 'subtitle') {
    const { parseSubs, readSubs } = await import('./subs');
    const { decodeText } = await import('./sheet');
    return readSubs(parseSubs(decodeText(new Uint8Array(await file.arrayBuffer()))));
  }
  return (await import('./text')).readWritten(file);
}

async function written(file: File, family: Family, to: TargetId, o: Options, ctx: Ctx): Promise<Out[]> {
  const text = await import('./text');
  const root = await toHtml(file, family);
  ctx.progress(0.3);
  stop(ctx.signal);
  if (to === 'pdf') return one(file.name, 'pdf', await text.toPdf(root, stemOf(file.name), o, ctx), MIME.pdf);
  if (to === 'docx') return one(file.name, 'docx', await text.toWord(root, file.name, o), MIME.docx);
  if (to === 'md') return one(file.name, 'md', await text.toMarkdown(root), MIME.md);
  if (to === 'html') return one(file.name, 'html', text.toWebPage(root, stemOf(file.name)), MIME.html);
  return one(file.name, 'txt', text.toPlain(root), MIME.txt);
}

async function pictures(pdf: Uint8Array, file: File, to: 'jpg' | 'png', o: Options, ctx: Ctx): Promise<Out[]> {
  const { pdfToPictures } = await import('./pdf');
  return pdfToPictures(new File([pdf as BlobPart], `${stemOf(file.name)}.pdf`, { type: MIME.pdf }), to, o, { ...ctx, progress: (p) => ctx.progress(0.5 + p / 2) });
}

async function table(file: File, to: TargetId, o: Options, ctx: Ctx): Promise<Out[]> {
  const s = await import('./sheet');
  const list = await s.readTables(file);
  ctx.progress(0.4);
  if (to === 'xlsx') return one(file.name, 'xlsx', s.writeXlsx(list), MIME.xlsx);
  if (to === 'csv') return list.map((t) => ({ name: `${stemOf(file.name)}${list.length > 1 ? `-${t.name.replace(/[\\/:*?"<>|]/g, ' ').trim()}` : ''}.csv`, blob: blobOf(s.writeCsv(t, o.comma), MIME.csv) }));
  if (to === 'json') return one(file.name, 'json', JSON.stringify(list.length > 1 ? Object.fromEntries(list.map((t) => [t.name, s.toObjects(t)])) : s.toObjects(list[0]!), null, 2), MIME.json);
  const text = await import('./text');
  const root = s.tablesToHtml(list, inert());
  if (to === 'pdf') return one(file.name, 'pdf', await text.toPdf(root, stemOf(file.name), o, ctx, 'table'), MIME.pdf);
  if (to === 'md') return one(file.name, 'md', await text.toMarkdown(root), MIME.md);
  return one(file.name, 'html', text.toWebPage(root, stemOf(file.name)), MIME.html);
}

async function portable(file: File, to: TargetId, o: Options, ctx: Ctx): Promise<Out[]> {
  const pdf = await import('./pdf');
  if (to === 'jpg' || to === 'png') return pdf.pdfToPictures(file, to, o, ctx);
  if (to === 'pptx') return pdf.pdfToSlides(file, o, ctx);
  if (to === 'shrink') return pdf.squeezePdf(file, o, ctx);
  if (to === 'cut') return pdf.cutPdf(file, o);
  const { root, size, font, page } = await pdf.readPdf(file, o, ctx, to === 'docx');
  const text = await import('./text');
  if (to === 'docx') return one(file.name, 'docx', await text.toWord(root, file.name, o, { size: Math.round(size * 2) / 2, font, page, lineHeight: 1.15 }), MIME.docx);
  if (to === 'md') return one(file.name, 'md', await text.toMarkdown(root), MIME.md);
  return one(file.name, 'txt', text.toPlain(root), MIME.txt);
}

/** One file to one format. Something meant to get lighter never comes back heavier: then it is the original. */
export async function convert(file: File, family: Family, to: TargetId, o: Options, ctx: Ctx): Promise<Out[]> {
  const out = await make(file, family, to, o, ctx);
  if (to !== 'shrink' || !out[0] || out[0].blob.size < file.size) return out;
  return [{ name: `${stemOf(out[0].name)}.${extOf(file.name)}`, blob: file }];
}

async function make(file: File, family: Family, to: TargetId, o: Options, ctx: Ctx): Promise<Out[]> {
  switch (family) {
    case 'image': {
      const img = await import('./image');
      if (to === 'pdf') return one(file.name, 'pdf', await img.picturesToPdf([file], o, ctx), MIME.pdf);
      if (to === 'shrink') return img.shrink(file, o, ctx);
      if (to === 'resize') return img.resize(file, o);
      if (to === 'turn') return img.turnPicture(file, o);
      if (to === 'gray') return img.gray(file);
      return img.toPicture(file, to as 'jpg', o, ctx);
    }
    case 'pdf':
      return portable(file, to, o, ctx);
    case 'word': {
      if (to !== 'pdf' && to !== 'jpg' && to !== 'png') return written(file, family, to, o, ctx);
      const pdf = await (await import('./word')).wordToPdf(file, to === 'pdf' ? ctx : { ...ctx, progress: (p) => ctx.progress(p / 2) });
      return to === 'pdf' ? one(file.name, 'pdf', pdf, MIME.pdf) : pictures(pdf, file, to, o, ctx);
    }
    case 'sheet':
      return table(file, to, o, ctx);
    case 'subtitle': {
      if (to !== 'srt' && to !== 'vtt') return written(file, family, to, o, ctx);
      const { parseSubs, writeSrt, writeVtt } = await import('./subs');
      const { decodeText } = await import('./sheet');
      const cues = parseSubs(decodeText(new Uint8Array(await file.arrayBuffer())));
      return to === 'srt' ? one(file.name, 'srt', writeSrt(cues), 'application/x-subrip') : one(file.name, 'vtt', writeVtt(cues), 'text/vtt;charset=utf-8');
    }
    case 'video':
    case 'audio': {
      if (to === 'speech') return (await import('./speech')).toWords(file, o, ctx);
      notTooHeavy(file);
      const m = await import('./media');
      if (to === 'mp4' || to === 'webm') return m.toVideo(file, to, o, ctx);
      if (to === 'gif') return m.videoToGif(file, o, ctx);
      if (to === 'cut') return m.cutMedia(file, o, ctx, family);
      if (to === 'mute') return m.toVideo(file, extOf(file.name) === 'webm' ? 'webm' : 'mp4', { ...o, start: 0, end: 0 }, ctx, { name: `${stemOf(file.name)}-khong-tieng`, mute: true, copy: true });
      if (to === 'shrink' && family === 'audio') return m.toSound(file, 'mp3', { ...o, start: 0, end: 0 }, ctx, `${stemOf(file.name)}-nen`);
      if (to === 'shrink') return m.toVideo(file, extOf(file.name) === 'webm' ? 'webm' : 'mp4', { ...o, start: 0, end: 0 }, ctx, { name: `${stemOf(file.name)}-nen` });
      return m.toSound(file, to as 'mp3', o, ctx);
    }
    case 'archive': {
      let files;
      try {
        files = unzipSync(new Uint8Array(await file.arrayBuffer()));
      } catch {
        throw new ConvertError('Tệp .zip bị hỏng hoặc có mật khẩu.');
      }
      const list = Object.entries(files).filter(([n, d]) => !n.endsWith('/') && !/(^|\/)(__MACOSX\/|\.DS_Store|Thumbs\.db)/.test(n) && d);
      if (!list.length) throw new ConvertError('Tệp .zip này trống.');
      const names = uniqueNames(list.map(([n]) => n.split('/').pop()!));
      return list.map(([, d], i) => ({ name: names[i]!, blob: blobOf(d, typeOf(names[i]!)) }));
    }
    default:
      return written(file, family, to, o, ctx);
  }
}

/** Heavier ones are only listened to, which reads them piece by piece; everything else needs room for the result. */
const HEAVY = 1024 ** 3;
function notTooHeavy(file: File) {
  if (file.size > HEAVY) throw new ConvertError(`“${file.name}” nặng ${fmtSize(file.size)}. Đổi, cắt và nén nhận tệp tới 1 GB, riêng Lời thoại nhận tới 4 GB.`);
}

/** Several files to one result. */
export async function together(files: File[], family: Family, to: TargetId, o: Options, ctx: Ctx): Promise<Out[]> {
  files.forEach(notTooHeavy);
  if (to === 'zip') return [{ name: files.length > 1 ? 'kaned-tep-nen.zip' : `${stemOf(files[0]!.name)}.zip`, blob: await pack(files.map((f) => ({ name: f.name, blob: f })), ctx) }];
  if (family === 'pdf') return (await import('./pdf')).joinPdfs(files, ctx);
  const img = await import('./image');
  if (to === 'gif') return one(files[0]!.name, 'gif', await img.picturesToGif(files, o, ctx), MIME.gif);
  return [{ name: `${stemOf(files[0]!.name)}-ghep.pdf`, blob: blobOf(await img.picturesToPdf(files, o, ctx), MIME.pdf) }];
}

/** Files in one .zip. What is already compressed is stored as it is. */
export async function pack(list: Out[], ctx?: Ctx): Promise<Blob> {
  const names = uniqueNames(list.map((x) => x.name));
  const files: AsyncZippable = {};
  for (const [i, x] of list.entries()) {
    if (ctx) stop(ctx.signal);
    files[names[i]!] = [new Uint8Array(await x.blob.arrayBuffer()), { level: /\.(jpe?g|png|webp|gif|heic|mp[34]|m4a|webm|mov|mkv|ogg|zip|docx|xlsx|pptx|pdf)$/i.test(x.name) ? 0 : 6 }];
    ctx?.progress((0.6 * (i + 1)) / list.length);
  }
  const data = await new Promise<Uint8Array>((ok, no) => zip(files, (e, d) => (e ? no(e) : ok(d))));
  return blobOf(data, MIME.zip);
}

const TYPES: Record<string, string> = { ...MIME, jpeg: MIME.jpg, svg: 'image/svg+xml', heic: 'image/heic', avif: 'image/avif', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg' };
export const typeOf = (name: string) => TYPES[extOf(name)] ?? 'application/octet-stream';

export { familyOf };
