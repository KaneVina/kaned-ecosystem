import {
  GitBranch,
  FileStack,
  Captions,
  ScanText,
  Quote,
  PenTool,
  Calculator,
  Route,
  Vote,
  CalendarDays,
  GraduationCap,
  Layers,
  Contact,
  MonitorCheck,
  Flame,
  KeyRound,
  Repeat2,
  type LucideIcon,
} from 'lucide-react';
import type { ToolArtName } from '@/components/illustrations/ToolArt';

/*
 * Kaned's modules, in one list: the header's "Công cụ" menu, the phone drawer, the tools sheet of the
 * phone tab bar, the dashboard cards and the search palette all read it. Adding a module is one entry.
 */

export interface Tool {
  to: string | null;
  label: string;
  /** A shorter name for the phone tools sheet, where a name gets two short lines under its icon. */
  short?: string;
  description: string;
  icon: LucideIcon;
  tone: string;
  /** Illustration for the module's card on the dashboard. */
  art: ToolArtName;
  /** Left out of the header's "Công cụ" menu because the header already links to it. */
  inNav?: boolean;
  /** A small pill after the label in the menu and the drawer ("Hay sử dụng", "Mới"). Not shown on tools still "Sắp có". */
  tag?: { text: string; tone: 'amber' | 'green' | 'violet' | 'blue' };
  /** Where it sits in the "Công cụ" menu. */
  group: ToolGroup;
  /** Shown in the "Nổi bật" column of the "Công cụ" menu instead of its group. */
  featured?: boolean;
}

export type ToolGroup = 'study' | 'utility' | 'other';
export const TOOL_GROUPS: { id: ToolGroup; label: string }[] = [
  { id: 'study', label: 'Học tập' },
  { id: 'utility', label: 'Tiện ích' },
  { id: 'other', label: 'Khác' },
];
const NEW = { text: 'Mới', tone: 'green' } as const;

/** The pill after a tool's label: "Sắp có" for tools not open yet, else its tag, never both. */
export function ToolPill({ tool }: { tool: Tool }) {
  if (!tool.to) return <span className="badge badge-gray tool-pill">Sắp có</span>;
  if (!tool.tag) return null;
  return <span className={`badge badge-${tool.tag.tone} tool-pill`}>{tool.tag.text}</span>;
}

/** The tools the "Công cụ" menu lists. */
export const MENU_TOOLS = (): Tool[] => TOOLS.filter((t) => !t.inNav);

/** The tools in the "Công cụ" menu. Adding a module is one line here. */
export const TOOLS: Tool[] = [
  {
    to: '/app/tools/gpa',
    label: 'Tính GPA',
    description: 'Quy đổi điểm hệ 10 sang hệ 4 và đặt mục tiêu',
    icon: Calculator,
    tone: 'violet',
    art: 'gpa',
    group: 'study',
  },
  {
    to: '/app/subjects',
    label: 'Môn học & điều kiện',
    description: 'Tra cứu môn, nhập điểm và xem điều kiện học',
    icon: GraduationCap,
    tone: 'teal',
    art: 'subjects',
    inNav: true,
    group: 'study',
  },
  {
    to: '/app/tools/pathway',
    label: 'Lộ trình tốt nghiệp',
    description: 'Xếp các môn còn lại theo từng kỳ để tốt nghiệp đúng hạn',
    icon: Route,
    tone: 'violet',
    art: 'roadmap',
    group: 'study',
  },
  {
    to: '/app/flashcards',
    label: 'Luyện đề',
    description: 'Luyện trắc nghiệm, lật thẻ và thi thử theo môn',
    icon: Layers,
    tone: 'amber',
    art: 'flashcards',
    tag: { text: 'Hay sử dụng', tone: 'amber' },
    featured: true,
    group: 'study',
  },
  {
    to: '/app/school-info',
    label: 'Tra cứu thông tin học đường',
    short: 'Thông tin học đường',
    description: 'Thông báo học vụ, giảng viên, cán bộ, phòng ban và tài nguyên của trường',
    icon: Contact,
    tone: 'teal',
    art: 'lecturers',
    group: 'utility',
  },
  {
    to: '/app/vec',
    label: 'Phòng thi ảo',
    description: 'Thi trắc nghiệm trực tuyến có giám sát và chấm điểm tự động',
    icon: MonitorCheck,
    tone: 'violet',
    art: 'vec',
    group: 'study',
  },
  {
    to: '/app/tools/votes',
    label: 'Biểu quyết cộng đồng',
    description: 'Bình chọn, khảo sát nhanh và chọn giờ họp chung cho nhóm',
    icon: Vote,
    tone: 'blue',
    art: 'meet',
    group: 'utility',
  },
  {
    to: '/app/tools/kagit',
    label: 'KaGit',
    description: 'Hướng dẫn cài đặt dự án GitHub cho Windows, macOS, Linux',
    icon: GitBranch,
    tone: 'violet',
    art: 'vec',
    group: 'utility',
  },
  {
    to: '/app/timetable',
    label: 'Thời khoá biểu',
    description: 'Lịch học, lịch thi và nhiệm vụ của lớp bạn',
    icon: CalendarDays,
    tone: 'blue',
    art: 'timetable',
    inNav: true,
    group: 'study',
  },
  {
    to: '/app/tools/convert',
    label: 'Đổi định dạng tệp',
    short: 'Đổi định dạng',
    description: 'Ảnh, PDF, Word, Excel, video, âm thanh: đổi, nén, cắt ngay trên máy',
    icon: Repeat2,
    tone: 'violet',
    art: 'convert',
    tag: NEW,
    group: 'utility',
  },
  {
    to: '/app/tools/pdf',
    label: 'Công cụ PDF',
    description: 'Ghép, tách, xoay, nén và xuất PDF ra ảnh, Word, chữ',
    icon: FileStack,
    tone: 'blue',
    art: 'library',
    tag: NEW,
    group: 'utility',
  },
  {
    to: '/app/tools/ocr',
    label: 'Chuyển đổi ảnh',
    description: 'Lấy chữ từ ảnh chụp, chuyển ảnh đề thi thành bộ đề .md',
    icon: ScanText,
    tone: 'teal',
    art: 'fe',
    tag: NEW,
    group: 'utility',
  },
  {
    to: '/app/tools/transcript',
    label: 'Video thành lời thoại',
    description: 'Chuyển video, .mp3, .m4a thành chữ, tải về .md hoặc .txt',
    icon: Captions,
    tone: 'violet',
    art: 'transcript',
    tag: NEW,
    group: 'utility',
  },
  {
    to: '/app/tools/citation',
    label: 'Trích dẫn',
    description: 'Tài liệu tham khảo APA 7, IEEE từ DOI hoặc BibTeX',
    icon: Quote,
    tone: 'violet',
    art: 'subjects',
    tag: NEW,
    group: 'study',
  },
  {
    to: '/app/tools/whiteboard',
    label: 'Bảng trắng',
    description: 'Vẽ sơ đồ, ghi chú tay, tự lưu trên máy',
    icon: PenTool,
    tone: 'amber',
    art: 'pe',
    tag: NEW,
    group: 'utility',
  },
  {
    to: '/app/tools/api',
    label: 'Kaned API',
    description: 'Tạo khoá để web khác đọc môn học, ngành, trường… Chỉ đọc, dữ liệu gốc không đổi',
    icon: KeyRound,
    tone: 'blue',
    art: 'vec',
    tag: NEW,
    group: 'utility',
  },
  {
    to: '/mieu',
    label: 'Cầu nguyện',
    description: 'Thắp hương ở Miếu Qua Môn, gửi lời nguyện và xin một quẻ xăm',
    icon: Flame,
    tone: 'amber',
    art: 'shrine',
    tag: { text: 'Mới', tone: 'green' },
    group: 'other',
    featured: true,
  },
];
