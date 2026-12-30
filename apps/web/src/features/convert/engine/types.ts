import type { TranscriptLang } from '@kaned/shared';
import type { Heard } from '../../transcript/engine/listen';
import type { Options } from '../formats';

export interface Out {
  name: string;
  blob: Blob;
  /** The words behind it when it was made by listening, so it can be opened for corrections and translation. */
  talk?: { file: File; lang: TranscriptLang; heard: Heard };
}
export interface Ctx {
  /** 0 to 1 for the file being worked on. */
  progress: (value: number) => void;
  signal: AbortSignal;
  /** What it is doing now, for long work, and the newest words heard. */
  say?: (text: string, words?: string) => void;
  /** True once the person wants to end early and keep what there is. */
  enough?: () => boolean;
}
export type Job = (file: File, o: Options, ctx: Ctx) => Promise<Out[]>;
export type GroupJob = (files: File[], o: Options, ctx: Ctx) => Promise<Out[]>;

/** Something the person can act on; its message is shown as it is. `goes`: another tool that can do it. */
export class ConvertError extends Error {
  constructor(
    message: string,
    readonly goes?: { to: string; label: string; files?: () => Promise<File[]> },
  ) {
    super(message);
  }
}

export function stop(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException('Đã dừng', 'AbortError');
}
/** Lets the page draw between two heavy steps. */
export const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

/** A page no one sees: pictures in it are not fetched and nothing runs. */
export const inert = () => document.implementation.createHTMLDocument('');

export const MIME = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
  zip: 'application/zip',
  txt: 'text/plain;charset=utf-8',
  md: 'text/markdown;charset=utf-8',
  html: 'text/html;charset=utf-8',
  csv: 'text/csv;charset=utf-8',
  json: 'application/json',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
} as const;

export const blobOf = (data: Uint8Array | string, type: string) => new Blob([data as BlobPart], { type });
