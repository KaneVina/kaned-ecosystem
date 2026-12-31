/*
 * What the converter knows about files: which family a file belongs to, what each family can become, and the
 * settings each result takes. No DOM and no engine here, so it can be tested on its own. Adding a format is one
 * entry in TARGETS plus its code in engine/.
 */

import type { TranscriptLang } from '@kaned/shared';

export type Family = 'image' | 'pdf' | 'word' | 'sheet' | 'slide' | 'text' | 'subtitle' | 'video' | 'audio' | 'archive' | 'other';

export const FAMILIES: Record<Family, { label: string; one: string; ext: string[]; mime: RegExp | null }> = {
  image: { label: 'Ảnh', one: 'ảnh', ext: ['jpg', 'jpeg', 'jfif', 'png', 'webp', 'heic', 'heif', 'avif', 'gif', 'bmp', 'svg', 'ico', 'tif', 'tiff'], mime: /^image\// },
  pdf: { label: 'PDF', one: 'PDF', ext: ['pdf'], mime: /^application\/pdf$/ },
  word: { label: 'Word', one: 'tệp Word', ext: ['docx'], mime: /wordprocessingml/ },
  sheet: { label: 'Bảng tính', one: 'bảng tính', ext: ['xlsx', 'xlsm', 'ods', 'csv', 'tsv', 'json'], mime: /spreadsheetml|opendocument\.spreadsheet|text\/csv|ms-excel$|application\/json/ },
  slide: { label: 'Slide', one: 'tệp slide', ext: ['pptx'], mime: /presentationml/ },
  text: { label: 'Văn bản', one: 'văn bản', ext: ['txt', 'md', 'markdown', 'html', 'htm'], mime: /^text\/(plain|markdown|html)/ },
  subtitle: { label: 'Phụ đề', one: 'phụ đề', ext: ['srt', 'vtt'], mime: /subrip|text\/vtt/ },
  video: { label: 'Video', one: 'video', ext: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'ts'], mime: /^video\// },
  audio: { label: 'Âm thanh', one: 'tệp tiếng', ext: ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac', 'weba'], mime: /^audio\// },
  archive: { label: 'Tệp nén', one: 'tệp .zip', ext: ['zip'], mime: /zip-compressed$|application\/zip$/ },
  other: { label: 'Loại khác', one: 'tệp', ext: [], mime: null },
};
export const FAMILY_ORDER = Object.keys(FAMILIES) as Family[];

/** Everything the file picker offers. Other files are still taken: they can be packed into a .zip. */
export const ACCEPT = FAMILY_ORDER.flatMap((f) => FAMILIES[f].ext.map((e) => `.${e}`)).join(',');

export const extOf = (name: string) => /\.([a-z0-9]{1,8})$/i.exec(name)?.[1]!.toLowerCase() ?? '';
export const stemOf = (name: string) => name.replace(/\.[a-z0-9]{1,8}$/i, '') || 'tep';

export function familyOf(file: { name: string; type?: string }): Family {
  const ext = extOf(file.name);
  for (const f of FAMILY_ORDER) if (FAMILIES[f].ext.includes(ext)) return f;
  if (ext) return 'other';
  return familyOfMime(file.type ?? '') ?? 'other';
}

/** While a file is being dragged in, browsers only tell its type, not its name. */
export function familyOfMime(type: string): Family | null {
  for (const f of FAMILY_ORDER) if (FAMILIES[f].mime?.test(type)) return f;
  return null;
}

/** Files people often have that a browser cannot open, and what to do about each. */
const OLD: Record<string, string> = {
  doc: 'Tệp .doc là Word đời cũ. Mở bằng Word, chọn Lưu thành .docx rồi thêm lại.',
  xls: 'Tệp .xls là Excel đời cũ. Mở bằng Excel, chọn Lưu thành .xlsx rồi thêm lại.',
  ppt: 'Tệp .ppt là PowerPoint đời cũ. Mở bằng PowerPoint, chọn Lưu thành .pptx rồi thêm lại.',
};
export const adviceFor = (name: string) => OLD[extOf(name)] ?? null;

/* ── settings ─────────────────────────────────────────────────────── */

export interface Options {
  quality: number;
  backdrop: 'white' | 'black';
  /** "50%" or a longest side in pixels ("1280"). */
  resize: string;
  /** Largest size allowed, in KB; 0 means "as small as looks good". */
  limitKb: number;
  turn: 90 | 180 | 270 | -1;
  dpi: 96 | 150 | 300;
  pages: string;
  sheet: 'image' | 'a4';
  paper: 'a4' | 'a5' | 'letter';
  wide: boolean | 'auto';
  font: 'serif' | 'sans';
  fontSize: number;
  squeeze: 'light' | 'normal' | 'strong';
  comma: ',' | ';';
  height: 0 | 1080 | 720 | 480;
  look: 'keep' | 'high' | 'normal' | 'low';
  kbps: number;
  /** Seconds; end 0 means "to the end". */
  start: number;
  end: number;
  gifWidth: number;
  gifFps: number;
  /** The language spoken in the file. */
  speech: TranscriptLang;
  /** The file its words are written to. */
  words: 'txt' | 'docx' | 'md' | 'srt';
  /** Put the time in front of each line. */
  times: boolean;
}
export const DEFAULTS: Options = {
  quality: 85,
  backdrop: 'white',
  resize: '50%',
  limitKb: 0,
  turn: 90,
  dpi: 150,
  pages: '',
  sheet: 'image',
  paper: 'a4',
  wide: false,
  font: 'serif',
  fontSize: 13,
  squeeze: 'normal',
  comma: ',',
  height: 0,
  look: 'keep',
  kbps: 192,
  start: 0,
  end: 0,
  gifWidth: 480,
  gifFps: 12,
  speech: 'vi',
  words: 'txt',
  times: false,
};

export type Control =
  | { key: keyof Options; label: string; kind: 'pick'; choices: { value: Options[keyof Options]; label: string }[]; note?: string; when?: (o: Options) => boolean }
  | { key: 'speech'; label: string; kind: 'speech'; note?: string }
  | { key: keyof Options; label: string; kind: 'slide'; min: number; max: number; step: number; unit: string; note?: string }
  | { key: 'resize'; label: string; kind: 'size'; note?: string }
  | { key: 'pages'; label: string; kind: 'pages'; note?: string }
  | { key: 'start'; label: string; kind: 'trim'; note?: string };

const pick = (key: keyof Options, label: string, choices: [Options[keyof Options], string][], note?: string): Control => ({ key, label, kind: 'pick', choices: choices.map(([value, l]) => ({ value, label: l })), note });
const QUALITY: Control = { key: 'quality', label: 'Chất lượng', kind: 'slide', min: 30, max: 100, step: 5, unit: '%' };
const BACKDROP = pick('backdrop', 'Nền cho phần trong suốt', [['white', 'Trắng'], ['black', 'Đen']]);
const PAGES: Control = { key: 'pages', label: 'Trang', kind: 'pages' };
const DPI = pick('dpi', 'Độ nét', [[96, 'Xem trên máy'], [150, 'Rõ'], [300, 'Để in']]);
const PAPER = pick('paper', 'Khổ giấy', [['a4', 'A4'], ['a5', 'A5'], ['letter', 'Letter']]);
const WIDE = pick('wide', 'Hướng', [[false, 'Dọc'], [true, 'Ngang']]);
const FONT = pick('font', 'Phông chữ', [['serif', 'Kiểu Times'], ['sans', 'Kiểu Arial']]);
const FONT_SIZE = pick('fontSize', 'Cỡ chữ', [[11, '11'], [12, '12'], [13, '13'], [14, '14']]);
const TRIM: Control = { key: 'start', label: 'Lấy đoạn', kind: 'trim' };
const KBPS = pick('kbps', 'Chất lượng tiếng', [[128, 'Nhẹ'], [192, 'Tốt'], [320, 'Cao nhất']]);
const HEIGHT = pick('height', 'Cỡ hình', [[0, 'Giữ nguyên'], [1080, '1080p'], [720, '720p'], [480, '480p']]);
const LOOK = pick('look', 'Chất lượng hình', [['keep', 'Giữ nguyên'], ['high', 'Cao'], ['normal', 'Vừa'], ['low', 'Nhẹ']]);
const LOOK_LESS = pick('look', 'Chất lượng hình', [['high', 'Cao'], ['normal', 'Vừa'], ['low', 'Nhẹ']]);
const COMMA = pick('comma', 'Dấu ngăn cột', [[',', 'Dấu phẩy'], [';', 'Chấm phẩy']], 'Excel tiếng Việt thường cần dấu chấm phẩy.');
const TEXT_LAYOUT = [PAPER, WIDE, FONT, FONT_SIZE];

/* ── targets ──────────────────────────────────────────────────────── */

export type TargetId =
  | 'jpg' | 'png' | 'webp' | 'gif' | 'bmp' | 'ico' | 'pdf' | 'docx' | 'pptx' | 'txt' | 'md' | 'html' | 'xlsx' | 'csv' | 'json' | 'srt' | 'vtt'
  | 'mp4' | 'webm' | 'mp3' | 'm4a' | 'wav' | 'ogg'
  | 'shrink' | 'resize' | 'crop' | 'turn' | 'gray' | 'join' | 'cut' | 'zip' | 'unzip' | 'mute'
  | 'speech' | 'to-ocr' | 'to-pdf-tool';

export interface Target {
  id: TargetId;
  /** The name on the slice. */
  label: string;
  /** A few words under it, when the name alone is not enough. */
  sub?: string;
  /** One line in the middle of the ring while the slice is pointed at. */
  hint: string;
  /** 0: another format. 1: the same file, changed. */
  face: 0 | 1;
  controls?: Control[];
  /** Fewest files it makes sense for. */
  min?: number;
  /** Takes every file at once and gives one result. */
  together?: boolean;
  /** Sends the files to another Kaned tool instead. */
  goes?: string;
  /** Dropping a file on it only chooses it: something has to be set before it starts. */
  asks?: boolean;
  /** Needs the browser to be able to write this. */
  needs?: keyof Can;
}

/** What this browser can write; checked once (engine/can.ts). */
export interface Can {
  webp: boolean;
  h264: boolean;
  vp9: boolean;
  aac: boolean;
  opus: boolean;
  /** Pictures and sound can be read and written frame by frame (WebCodecs). */
  media: boolean;
}

const ZIP: Target = { id: 'zip', label: 'ZIP', sub: 'gói lại', hint: 'Gói các tệp vào một tệp .zip', face: 1, together: true };
const TO_JPG: Target = { id: 'jpg', label: 'JPG', hint: 'Ảnh nhẹ, mở được ở mọi nơi', face: 0, controls: [QUALITY, BACKDROP] };
const TO_PNG: Target = { id: 'png', label: 'PNG', hint: 'Giữ nguyên từng điểm ảnh và nền trong suốt', face: 0 };
const PAGE_JPG: Target = { ...TO_JPG, hint: 'Mỗi trang thành một ảnh JPG', controls: [DPI, PAGES] };
const PAGE_PNG: Target = { ...TO_PNG, hint: 'Mỗi trang thành một ảnh PNG sắc nét', controls: [DPI, PAGES] };
const TEXT_PDF: Target = { id: 'pdf', label: 'PDF', hint: 'Chữ vẫn chọn và tìm được', face: 0, controls: TEXT_LAYOUT };
const TEXT_DOCX: Target = { id: 'docx', label: 'Word', sub: '.docx', hint: 'Mở và sửa được bằng Word', face: 0, controls: [FONT, FONT_SIZE] };
const TO_TXT: Target = { id: 'txt', label: 'TXT', hint: 'Chỉ lấy chữ, bỏ hết định dạng', face: 0 };
const TO_MD: Target = { id: 'md', label: 'Markdown', sub: '.md', hint: 'Chữ có đề mục, danh sách, bảng', face: 0 };
const TO_HTML: Target = { id: 'html', label: 'HTML', hint: 'Mở bằng trình duyệt', face: 0 };
const SOUND: Target[] = [
  { id: 'mp3', label: 'MP3', hint: 'Nghe được trên mọi máy', face: 0, controls: [KBPS, TRIM] },
  { id: 'm4a', label: 'M4A', hint: 'Nhẹ hơn MP3, hợp với iPhone', face: 0, controls: [KBPS, TRIM], needs: 'aac' },
  { id: 'wav', label: 'WAV', hint: 'Tiếng gốc, không nén', face: 0, controls: [TRIM] },
  { id: 'ogg', label: 'OGG', hint: 'Tiếng nén Opus, rất nhẹ', face: 0, controls: [KBPS, TRIM], needs: 'opus' },
];
const SPEECH: Target = {
  id: 'speech', label: 'Lời thoại', sub: 'thành chữ', hint: 'Nghe và chép lại lời nói thành chữ hoặc phụ đề', face: 0, asks: true,
  controls: [
    { key: 'speech', label: 'Tiếng nói trong tệp', kind: 'speech' },
    pick('words', 'Lưu thành', [['txt', 'TXT'], ['docx', 'Word'], ['md', 'Markdown'], ['srt', 'Phụ đề']]),
    { ...pick('times', 'Mốc thời gian đầu mỗi câu', [[false, 'Không'], [true, 'Có']]), when: (o: Options) => o.words !== 'srt' } as Control,
  ],
};

export const TARGETS: Record<Family, Target[]> = {
  image: [
    TO_JPG,
    TO_PNG,
    { id: 'webp', label: 'WEBP', hint: 'Nhẹ hơn JPG, hợp để đưa lên web', face: 0, controls: [QUALITY], needs: 'webp' },
    { id: 'pdf', label: 'PDF', hint: 'Mỗi ảnh thành một tệp PDF', face: 0, controls: [pick('sheet', 'Khổ trang', [['image', 'Theo ảnh'], ['a4', 'A4']])] },
    { id: 'ico', label: 'ICO', hint: 'Biểu tượng cho web và Windows', face: 0 },
    { id: 'bmp', label: 'BMP', hint: 'Ảnh không nén, cho phần mềm cũ', face: 0, controls: [BACKDROP] },
    {
      id: 'shrink', label: 'Nén ảnh', sub: 'cho nhẹ', hint: 'Giảm dung lượng, giữ độ nét nhìn thấy được', face: 1,
      controls: [pick('limitKb', 'Nặng nhất', [[0, 'Tự chọn'], [2048, '2 MB'], [1024, '1 MB'], [500, '500 KB'], [200, '200 KB']])],
    },
    { id: 'resize', label: 'Đổi cỡ', sub: 'to, nhỏ', hint: 'Đổi chiều rộng và chiều cao', face: 1, controls: [{ key: 'resize', label: 'Cỡ mới, theo % hoặc số px cạnh dài', kind: 'size' }] },
    { id: 'crop', label: 'Cắt ảnh', sub: 'một phần', hint: 'Kéo khung để lấy một phần ảnh', face: 1 },
    { id: 'turn', label: 'Xoay', sub: 'lật', hint: 'Xoay hoặc lật ngang', face: 1, controls: [pick('turn', 'Hướng', [[270, 'Sang trái'], [90, 'Sang phải'], [180, 'Nửa vòng'], [-1, 'Lật ngang']])] },
    { id: 'gray', label: 'Đen trắng', hint: 'Bỏ màu, hợp để in', face: 1 },
    { id: 'join', label: 'Ghép PDF', sub: 'một tệp', hint: 'Tất cả ảnh vào một tệp PDF, theo thứ tự', face: 1, min: 2, together: true, controls: [pick('sheet', 'Khổ trang', [['image', 'Theo ảnh'], ['a4', 'A4']])] },
    { id: 'gif', label: 'GIF', sub: 'ảnh động', hint: 'Các ảnh nối nhau thành ảnh động', face: 0, min: 2, together: true, controls: [pick('gifWidth', 'Chiều rộng', [[320, '320'], [480, '480'], [720, '720']])] },
    { id: 'to-ocr', label: 'Lấy chữ', sub: 'từ ảnh', hint: 'Mở công cụ Chuyển đổi ảnh để đọc chữ', face: 1, goes: '/app/tools/ocr' },
    ZIP,
  ],
  pdf: [
    PAGE_JPG,
    PAGE_PNG,
    { id: 'docx', label: 'Word', sub: '.docx', hint: 'Giữ đoạn văn, cỡ chữ, bảng có khung và hình', face: 0, controls: [PAGES] },
    { id: 'pptx', label: 'PowerPoint', sub: '.pptx', hint: 'Mỗi trang là hình của một slide', face: 0, controls: [PAGES] },
    { ...TO_TXT, controls: [PAGES] },
    { ...TO_MD, controls: [PAGES] },
    { id: 'shrink', label: 'Nén PDF', sub: 'cho nhẹ', hint: 'Làm nhẹ hình bên trong, chữ giữ nguyên', face: 1, controls: [pick('squeeze', 'Mức nén', [['light', 'Nhẹ tay'], ['normal', 'Vừa'], ['strong', 'Mạnh']])] },
    { id: 'join', label: 'Ghép PDF', sub: 'một tệp', hint: 'Nối các tệp theo thứ tự trong danh sách', face: 1, min: 2, together: true },
    { id: 'cut', label: 'Trích trang', hint: 'Chỉ giữ những trang bạn chọn', face: 1, controls: [PAGES] },
    { id: 'to-pdf-tool', label: 'Sắp xếp', sub: 'xoay, tách', hint: 'Mở Công cụ PDF để kéo thả từng trang', face: 1, goes: '/app/tools/pdf' },
    ZIP,
  ],
  word: [
    { ...TEXT_PDF, hint: 'Giữ trang, bảng, hình; chữ vẫn chọn được', controls: undefined },
    PAGE_JPG,
    PAGE_PNG,
    TO_HTML,
    TO_MD,
    TO_TXT,
    ZIP,
  ],
  sheet: [
    { id: 'xlsx', label: 'Excel', sub: '.xlsx', hint: 'Mở và tính toán được bằng Excel', face: 0 },
    { id: 'csv', label: 'CSV', hint: 'Mỗi trang tính thành một tệp chữ', face: 0, controls: [COMMA] },
    { id: 'json', label: 'JSON', hint: 'Mỗi dòng thành một mục, cho lập trình', face: 0 },
    { ...TEXT_PDF, hint: 'Bảng có kẻ khung, tự thu vừa trang', controls: [PAPER, pick('wide', 'Hướng', [['auto', 'Tự chọn'], [false, 'Dọc'], [true, 'Ngang']]), FONT] },
    TO_HTML,
    TO_MD,
    ZIP,
  ],
  slide: [
    { ...TEXT_DOCX, hint: 'Chữ và hình từng slide thành dàn ý Word' },
    { ...TEXT_PDF, hint: 'Dàn ý chữ và hình của từng slide' },
    TO_MD,
    TO_TXT,
    TO_HTML,
    ZIP,
  ],
  text: [TEXT_PDF, TEXT_DOCX, TO_HTML, TO_MD, TO_TXT, ZIP],
  subtitle: [
    { id: 'srt', label: 'SRT', hint: 'Phụ đề cho hầu hết trình phát', face: 0 },
    { id: 'vtt', label: 'VTT', hint: 'Phụ đề cho web và YouTube', face: 0 },
    { ...TO_TXT, hint: 'Chỉ lời thoại, bỏ mốc thời gian' },
    { ...TEXT_DOCX, hint: 'Lời thoại thành văn bản Word' },
    ZIP,
  ],
  video: [
    { id: 'mp4', label: 'MP4', hint: 'Phát được trên mọi điện thoại', face: 0, controls: [HEIGHT, LOOK, TRIM], needs: 'media' },
    { id: 'webm', label: 'WEBM', hint: 'Nhẹ, cho trang web', face: 0, controls: [HEIGHT, LOOK, TRIM], needs: 'vp9' },
    { ...SOUND[0]!, sub: 'tách tiếng', hint: 'Chỉ lấy phần tiếng' },
    { ...SOUND[1]!, sub: 'tách tiếng', hint: 'Chỉ lấy phần tiếng, nhẹ hơn MP3' },
    { ...SOUND[2]!, sub: 'tách tiếng', hint: 'Chỉ lấy phần tiếng, không nén' },
    { id: 'gif', label: 'GIF', sub: 'ảnh động', hint: 'Một đoạn ngắn, tối đa 15 giây', face: 0, controls: [TRIM, pick('gifWidth', 'Chiều rộng', [[320, '320'], [480, '480'], [720, '720']])], needs: 'media' },
    SPEECH,
    { id: 'shrink', label: 'Nén video', sub: 'cho nhẹ', hint: 'Giảm cỡ hình và chất lượng', face: 1, controls: [pick('height', 'Cỡ hình', [[720, '720p'], [480, '480p'], [0, 'Giữ nguyên']]), LOOK_LESS], needs: 'media' },
    { id: 'cut', label: 'Cắt đoạn', hint: 'Chỉ giữ một đoạn của video', face: 1, controls: [TRIM], needs: 'media' },
    { id: 'mute', label: 'Bỏ tiếng', hint: 'Giữ hình, xoá phần tiếng', face: 1, needs: 'media' },
    ZIP,
  ],
  audio: [...SOUND, SPEECH, { id: 'shrink', label: 'Nén tiếng', sub: 'cho nhẹ', hint: 'Thành MP3 nhẹ, đủ nghe giọng nói', face: 1, controls: [pick('kbps', 'Mức nhẹ', [[128, 'Nhạc'], [64, 'Giọng nói'], [32, 'Nhẹ nhất']])] }, { id: 'cut', label: 'Cắt đoạn', hint: 'Chỉ giữ một đoạn', face: 1, controls: [TRIM] }, ZIP],
  archive: [{ id: 'unzip', label: 'Giải nén', hint: 'Lấy các tệp bên trong ra', face: 0 }],
  other: [{ ...ZIP, face: 0 }],
};

const SAME: Partial<Record<TargetId, string[]>> = { jpg: ['jpg', 'jpeg', 'jfif'], html: ['html', 'htm'], md: ['md', 'markdown'], ogg: ['ogg', 'oga', 'opus'], webm: ['webm'], mp4: ['mp4', 'm4v'], xlsx: ['xlsx'] };

/** What these files (all of one family) can become here, in the order the ring shows it. */
export function targetsFor(family: Family, names: string[], can: Can): Target[] {
  const list = TARGETS[family].filter((t) => {
    if (t.needs && !can[t.needs]) return false;
    if (t.min && names.length < t.min) return false;
    // A format every file already has is not a choice. Pictures and sound keep it: saving again at another quality is one.
    const same = SAME[t.id] ?? [t.id];
    if (t.face === 0 && !t.controls?.length && names.length && names.every((n) => same.includes(extOf(n)))) return false;
    return true;
  });
  // With nothing else to change, packing joins the formats instead of sitting alone on the other side.
  return list.some((t) => t.face === 1 && t.id !== 'zip') ? list : list.map((t) => ({ ...t, face: 0 as const }));
}

/** For the ring that opens under a drag, when only the types are known. */
export function dragTargets(family: Family, count: number, can: Can): Target[] {
  return targetsFor(family, Array.from({ length: count }, () => ''), can);
}

/** Starting values that suit one target better than the shared defaults. */
export const PRESET: Partial<Record<string, Partial<Options>>> = {
  'video:shrink': { height: 720, look: 'normal' },
  'audio:shrink': { kbps: 64 },
  'sheet:pdf': { wide: 'auto', font: 'sans' },
  'subtitle:docx': { fontSize: 13 },
};

/* ── names and numbers ────────────────────────────────────────────── */

/** "bao cao.pdf" twice → "bao cao.pdf", "bao cao (2).pdf". */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const key = n.toLowerCase();
    const k = (seen.get(key) ?? 0) + 1;
    seen.set(key, k);
    if (k === 1) return n;
    const ext = extOf(n);
    const next = ext ? `${n.slice(0, -(ext.length + 1))} (${k}).${ext}` : `${n} (${k})`;
    seen.set(next.toLowerCase(), 1);
    return next;
  });
}

export function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1000) return `${Math.max(1, Math.round(kb))} KB`;
  const mb = kb / 1024;
  if (mb >= 1000) return `${(mb / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} GB`;
  return `${mb.toLocaleString('vi-VN', { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`;
}

/** How much lighter (negative) or heavier the result is, in whole percent; null when it hardly changed. */
export function change(from: number, to: number): number | null {
  if (!from) return null;
  const p = Math.round((to / from - 1) * 100);
  return Math.abs(p) < 1 ? null : p;
}

/** "1:05", "0:07.5", "75" → seconds; null when it is not a time. */
export function parseTime(text: string): number | null {
  const s = text.trim().replace(',', '.');
  if (!s) return 0;
  const m = /^(?:(?:(\d+):)?(\d{1,2}):)?(\d+(?:\.\d+)?)$/.exec(s);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3]);
}
export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.round(sec * 10) / 10);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s - h * 3600 - m * 60;
  const rest = Number.isInteger(r) ? String(r).padStart(2, '0') : r.toFixed(1).padStart(4, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`;
}
