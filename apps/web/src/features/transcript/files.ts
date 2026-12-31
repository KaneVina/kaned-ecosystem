import { TRANSCRIPT_LIMITS, transcriptTarget, type TranscriptLang } from '@kaned/shared';
import { newIdempotencyKey, toApiError } from '@/lib/api';
import { getTranscript, saveTranscript } from './api';
import type { Heard } from './engine/listen';

/** The file behind each transcript saved since the page was opened, so it can be played next to its text. */
const files = new Map<string, File>();
export const fileOf = (id: string) => files.get(id) ?? null;
export const forgetFile = (id: string) => files.delete(id);
addEventListener('kaned:signout', () => files.clear());

/** What has been saved already: opening the same words again finds the corrections made to them. */
const saved = new WeakMap<Heard, string>();
const round = (n: number) => Math.round(n * 100) / 100;

/** Keeps what was heard on Kaned for a day, to be corrected and translated. Returns its id. */
export async function keepTranscript(file: File, lang: TranscriptLang, heard: Heard): Promise<string> {
  const before = saved.get(heard);
  if (before) {
    try {
      return (await getTranscript(before)).id;
    } catch (e) {
      if (toApiError(e).status !== 404) throw e; // deleted or past its day: saved anew below
    }
  }
  const { id } = await saveTranscript(
    {
      title: (file.name.replace(/\.[^.]{1,5}$/, '').trim() || 'Lời thoại').slice(0, 160),
      seconds: round(heard.at),
      lang,
      lines: heard.lines.slice(0, TRANSCRIPT_LIMITS.lines).map((l) => ({ s: round(l.s), e: round(l.e), t: l.t.slice(0, 2000) })),
    },
    newIdempotencyKey(),
  );
  files.set(id, file);
  saved.set(heard, id);
  return id;
}

export const targetLabel = (lang: TranscriptLang) => (transcriptTarget(lang) === 'vi' ? 'tiếng Việt' : 'tiếng Anh');
export const isSoundOnly = (f: File) => f.type.startsWith('audio/') || /\.(mp3|m4a|wav|aac|ogg|opus|flac)$/i.test(f.name);
