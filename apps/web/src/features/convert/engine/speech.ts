import { clockOf, transcriptFileName, transcriptParagraphs, transcriptText, type TranscriptLang } from '@kaned/shared';
import { fmtDuration } from '@/lib/format';
import { listen, type Heard } from '../../transcript/engine/listen';
import { modelReady } from '../../transcript/engine/models';
import { SoundError } from '../../transcript/engine/sound';
import { stemOf, type Options } from '../formats';
import { cuesOf, writeSrt } from './subs';
import { blobOf, ConvertError, inert, MIME, type Ctx, type Out } from './types';

/** What was heard in each file, so another file type of the same words needs no second listening. */
const known = new WeakMap<File, Partial<Record<TranscriptLang, Heard>>>();
const mb = (n: number) => Math.round(n / 1024 / 1024);

async function hear(file: File, lang: TranscriptLang, ctx: Ctx): Promise<Heard> {
  const before = known.get(file)?.[lang];
  if (before) return before;
  // Downloading the model is a good part of the first run, and nothing after that.
  const intro = (await modelReady(lang)) ? 0.04 : 0.35;
  let seconds = 0;
  let since = 0;
  ctx.say?.('Đang mở tệp…');
  try {
    const heard = await listen(
      file,
      lang,
      {
        opened: (s) => (seconds = s),
        model: (done, total) => {
          ctx.progress((done / total) * intro);
          ctx.say?.(intro > 0.1 && done < total ? `Đang tải bộ nhận dạng, chỉ lần đầu: ${mb(done)}/${mb(total)} MB` : 'Đang khởi động bộ nhận dạng…');
        },
        started: () => {
          since = performance.now();
          ctx.progress(intro);
          ctx.say?.(`Đang nghe ${clockOf(0)} / ${clockOf(seconds)}`);
        },
        heard: (lines, at) => {
          ctx.progress(intro + (1 - intro) * (at / seconds));
          const left = ((performance.now() - since) / 1000 / at) * (seconds - at);
          ctx.say?.(`Đang nghe ${clockOf(at)} / ${clockOf(seconds)}${left > 1 ? `, còn khoảng ${fmtDuration(left)}` : ''}`, lines[lines.length - 1]?.t);
        },
        enough: ctx.enough,
      },
      ctx.signal,
    );
    if (!ctx.enough?.()) known.set(file, { ...known.get(file), [lang]: heard });
    return heard;
  } catch (e) {
    if (e instanceof SoundError) throw new ConvertError(e.message);
    throw e;
  }
}

/** A video or sound file → what is said in it, as the kind of file asked for. */
export async function toWords(file: File, o: Options, ctx: Ctx): Promise<Out[]> {
  const lang = o.speech;
  const heard = await hear(file, lang, ctx);
  const title = stemOf(file.name);
  const tr = { title, seconds: heard.at, lang, lines: heard.lines };
  const talk = { file, lang, heard };
  if (o.words === 'srt') return [{ name: `${title}.srt`, blob: blobOf(writeSrt(cuesOf(heard.lines)), 'application/x-subrip'), talk }];
  if (o.words === 'docx') {
    const doc = inert();
    const root = doc.createElement('div');
    const put = (tag: string, text: string) => {
      const el = root.appendChild(doc.createElement(tag));
      el.textContent = text;
      return el;
    };
    put('h1', title);
    put('p', `Thời lượng ${clockOf(heard.at)}`);
    for (const l of o.times ? heard.lines : transcriptParagraphs(heard.lines)) {
      const p = put('p', '');
      if (o.times) {
        const b = p.appendChild(doc.createElement('strong'));
        b.textContent = clockOf(l.s);
        p.append('  ');
      }
      p.append(l.t);
    }
    return [{ name: `${title}.docx`, blob: blobOf(await (await import('./text')).toWord(root, file.name, o), MIME.docx), talk }];
  }
  return [{ name: transcriptFileName(title, o.words), blob: blobOf(transcriptText(tr, { format: o.words, times: o.times, view: 'source' }), MIME[o.words]), talk }];
}
