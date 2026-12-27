/**
 * Offline copies of documents: what the API hands the web app so it can keep a file on the device and know, down to
 * the last byte, that it is the right one. The web app encrypts it (apps/web/src/features/offline/vault).
 */
import { isExternalFormat } from './domain.js';

/** Files travel in pieces of this size: under what a host allows in one response, and a lost one is asked for again alone. */
export const OFFLINE_PIECE_BYTES = 4_000_000;

/** Offline copies open for this long after the last time the server was reached; as long as a sign-in lasts. */
export const OFFLINE_DAYS = 30;

/** Most documents one status call may ask about. */
export const OFFLINE_STATUS_MAX = 100;

/** Links and GitHub documents live elsewhere: there is no file to keep. */
export const canKeepOffline = (format: string) => !isExternalFormat(format);

export const offlinePieceCount = (bytes: number, piece = OFFLINE_PIECE_BYTES) => Math.ceil(bytes / piece);

/** GET /documents/:id/offline */
export interface OfflineManifestDto {
  id: string;
  title: string;
  format: string;
  /** Real extension of the stored file ("docx", "mp4"), for the name of an exported copy. */
  ext: string;
  version: string | null;
  internal: boolean;
  bytes: number;
  pieceBytes: number;
  /** SHA-256 (hex) of every piece, in order. A piece that does not match is never stored. */
  pieces: string[];
  /** SHA-256 (hex) of the whole file. */
  sha256: string;
  /** Changes when the stored file is replaced. Says nothing about where it is kept. */
  fingerprint: string;
}

/** The API is still fetching the file from storage: ask again shortly. */
export interface OfflinePreparingDto {
  preparing: true;
}

/**
 * same: the copy is still the current file · changed: a newer file is out · gone: no longer in the library ·
 * revoked: this account may no longer keep it, so the copy must be deleted.
 */
export type OfflineCopyState = 'same' | 'changed' | 'gone' | 'revoked';

/** GET /documents/offline/status?ids=a,b */
export interface OfflineStatusDto {
  items: { id: string; state: OfflineCopyState }[];
}
