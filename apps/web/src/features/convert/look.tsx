import { AudioLines, Archive, Captions, Combine, Crop, FileText, FileType2, Film, FolderArchive, Image, Minimize2, Presentation, RotateCw, ScanText, Scissors, Shapes, SlidersHorizontal, Table2, Contrast, VolumeX, Scaling, type LucideIcon, File as FileIcon } from 'lucide-react';
import type { Family, TargetId } from './formats';

/** The colour each kind of file has everywhere on this page (the same as Kaned's file badges). */
export const HUE: Partial<Record<TargetId, string>> = {
  pdf: 'var(--pdf)',
  docx: 'var(--docx)',
  pptx: 'var(--pptx)',
  xlsx: 'var(--xlsx)',
  csv: 'var(--xlsx)',
  json: '#5B4BC4',
  html: '#C2571A',
  md: '#4A5468',
  txt: '#7A8395',
  srt: '#4A5468',
  vtt: '#4A5468',
  jpg: '#0A7EA4',
  png: '#13857A',
  webp: '#2F8F5B',
  gif: '#B4577E',
  ico: '#7A5BC4',
  bmp: '#7A8395',
  mp4: '#C8455F',
  webm: '#A44A7D',
  mp3: 'var(--amber)',
  m4a: '#C97A16',
  wav: '#A8741B',
  ogg: '#8A6A1E',
  speech: '#5B4BC4',
};
export const hueOf = (ext: string) => (HUE as Record<string, string>)[ext] ?? 'var(--ink-3)';
export const FAMILY_HUE: Record<Family, string> = { image: '#0A7EA4', pdf: 'var(--pdf)', word: 'var(--docx)', sheet: 'var(--xlsx)', slide: 'var(--pptx)', text: '#4A5468', subtitle: '#5B4BC4', video: '#C8455F', audio: '#B9790F', archive: '#7A5BC4', other: '#7A8395' };
export const FAMILY_ICON: Record<Family, LucideIcon> = { image: Image, pdf: FileText, word: FileType2, sheet: Table2, slide: Presentation, text: FileText, subtitle: Captions, video: Film, audio: AudioLines, archive: Archive, other: FileIcon };
export const ACTION_ICON: Partial<Record<TargetId, LucideIcon>> = { shrink: Minimize2, resize: Scaling, crop: Crop, turn: RotateCw, gray: Contrast, join: Combine, cut: Scissors, mute: VolumeX, zip: FolderArchive, unzip: FolderArchive, 'to-ocr': ScanText, 'to-pdf-tool': SlidersHorizontal };
export const SHAPES = Shapes;
