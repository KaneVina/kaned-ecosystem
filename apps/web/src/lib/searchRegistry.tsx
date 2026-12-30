import {
  Award,
  Bell,
  BellRing,
  Bookmark,
  BookOpen,
  Building2,
  CalendarDays,
  CloudUpload,
  Files,
  GraduationCap,
  HardDriveDownload,
  History,
  Home,
  Layers,
  Library,
  Link2,
  Megaphone,
  Settings,
  ShieldCheck,
  Smartphone,
  User,
  UserCog,
  Users,
  Vote,
  type LucideIcon,
} from 'lucide-react';
import { TOOLS } from '@/components/layout/tools';

/** One place the search palette can open: a page, a tool, a tab of a page, or an action. */
export interface RegistryEntry {
  id: string;
  label: string;
  /** Where it sits: "Công cụ › Tiện ích". */
  crumb: string;
  icon: LucideIcon;
  to: string;
  /** Other words people use, old names included. */
  keywords: string[];
  tone: 'blue' | 'violet' | 'teal' | 'amber' | 'green' | 'rose' | 'gray';
  kind: 'page' | 'tool' | 'tab' | 'action';
  /** Shown to moderators and admins only (ADMIN: admins only). */
  staff?: 'staff' | 'admin';
}

const GROUP_LABEL = { study: 'Học tập', utility: 'Tiện ích', other: 'Khác' } as const;
/** Old names and other words for each tool, so they are still found. */
const TOOL_WORDS: Record<string, string[]> = {
  '/app/tools/gpa': ['điểm', 'hệ 4', 'gpa', 'trung bình'],
  '/app/subjects': ['chương trình', 'tiên quyết', 'môn'],
  '/app/tools/pathway': ['tốt nghiệp', 'kế hoạch học', 'planner'],
  '/app/flashcards': ['flashcard', 'lật thẻ', 'trắc nghiệm', 'bộ đề', 'quiz', 'ôn thi'],
  '/app/school-info': ['Tra cứu giảng viên', 'giảng viên', 'thầy cô', 'phòng ban', 'thông báo học vụ'],
  '/app/vec': ['VEC', 'thi thử', 'thi trực tuyến', 'giám sát'],
  '/app/tools/votes': ['Hẹn họp nhóm', 'bình chọn', 'khảo sát', 'họp nhóm', 'poll'],
  '/app/tools/kagit': ['github', 'cài đặt', 'git', 'repo'],
  '/app/timetable': ['TKB', 'lịch học', 'lịch thi'],
  '/mieu': ['miếu', 'qua môn', 'xin xăm', 'thắp hương'],
  '/app/tools/convert': ['đổi đuôi tệp', 'chuyển đổi file', 'convert', 'heic sang jpg', 'word sang pdf', 'pdf sang word', 'nén ảnh', 'cắt ảnh', 'đổi cỡ ảnh', 'mp4 sang mp3', 'tách nhạc', 'cắt video', 'video sang chữ', 'lời thoại', 'phụ đề', 'srt', 'excel sang pdf', 'csv', 'webp', 'gif'],
  '/app/tools/pdf': ['ghép pdf', 'tách pdf', 'merge', 'split', 'xoay trang', 'nén pdf', 'pdf sang ảnh', 'pdf sang word'],
  '/app/tools/ocr': ['Ảnh thành chữ', 'ocr', 'nhận dạng chữ', 'scan', 'quét chữ', 'ảnh đề', 'bộ đề md', 'fuexam', 'tiện ích', 'extension'],
  '/app/tools/transcript': ['lời thoại', 'phụ đề', 'transcript', 'speech to text', 'chuyển giọng nói', 'gỡ băng', 'ghi âm', 'mp3', 'm4a', 'mp4', 'video thành chữ', 'dịch video'],
  '/app/tools/citation': ['APA', 'IEEE', 'tài liệu tham khảo', 'bibtex', 'DOI', 'cite'],
  '/app/tools/whiteboard': ['vẽ', 'sơ đồ', 'excalidraw', 'draw'],
};

const PAGES: RegistryEntry[] = [
  { id: 'home', label: 'Tổng quan', crumb: 'Trang', icon: Home, to: '/app', keywords: ['trang chủ', 'dashboard', 'home'], tone: 'blue', kind: 'page' },
  { id: 'library', label: 'Thư viện', crumb: 'Trang', icon: Library, to: '/app/library', keywords: ['tài liệu', 'đề thi', 'slide', 'giáo trình'], tone: 'blue', kind: 'page' },
  { id: 'saved', label: 'Đã lưu', crumb: 'Trang', icon: Bookmark, to: '/app/saved', keywords: ['bookmark', 'yêu thích'], tone: 'amber', kind: 'page' },
  { id: 'offline', label: 'Học ngoại tuyến', crumb: 'Trang', icon: HardDriveDownload, to: '/app/offline', keywords: ['offline', 'không có mạng', 'tải về máy', 'cài ứng dụng', 'pwa', 'mã hoá', 'mật khẩu kho'], tone: 'green', kind: 'page' },
  { id: 'reminders', label: 'Nhắc lịch mỗi ngày', crumb: 'Thời khoá biểu', icon: BellRing, to: '/app/timetable?remind=1', keywords: ['thông báo', 'báo lịch học', 'giờ báo', 'chuông', 'notification'], tone: 'blue', kind: 'page' },
  { id: 'install', label: 'Cài Kaned lên điện thoại', crumb: 'Hướng dẫn', icon: Smartphone, to: '/install', keywords: ['cài ứng dụng', 'tải app', 'iphone', 'ios 16.4', 'android', 'màn hình chính', 'pwa'], tone: 'violet', kind: 'page' },
  { id: 'profile', label: 'Hồ sơ', crumb: 'Tài khoản', icon: User, to: '/app/profile', keywords: ['profile', 'cá nhân', 'tài khoản'], tone: 'violet', kind: 'page' },
  { id: 'profile-uploads', label: 'Tài liệu đã tải lên', crumb: 'Hồ sơ', icon: Files, to: '/app/profile?tab=uploads', keywords: ['của tôi', 'upload'], tone: 'violet', kind: 'tab' },
  { id: 'profile-certs', label: 'Chứng nhận', crumb: 'Hồ sơ', icon: Award, to: '/app/profile?tab=certs', keywords: ['certificate', 'thành tích'], tone: 'violet', kind: 'tab' },
  { id: 'settings', label: 'Cài đặt', crumb: 'Tài khoản', icon: Settings, to: '/app/settings', keywords: ['settings', 'mật khẩu', 'giao diện', 'thông báo'], tone: 'gray', kind: 'page' },
  { id: 'si-notices', label: 'Thông báo học vụ', crumb: 'Tra cứu thông tin học đường', icon: Bell, to: '/app/school-info?tab=notices', keywords: ['bảng tin', 'lịch thi', 'thông báo'], tone: 'teal', kind: 'tab' },
  { id: 'si-lecturers', label: 'Giảng viên', crumb: 'Tra cứu thông tin học đường', icon: GraduationCap, to: '/app/school-info?tab=lecturers', keywords: ['thầy cô', 'gv', 'Tra cứu giảng viên'], tone: 'teal', kind: 'tab' },
  { id: 'si-staff', label: 'Cán bộ', crumb: 'Tra cứu thông tin học đường', icon: UserCog, to: '/app/school-info?tab=staff', keywords: ['nhân viên'], tone: 'teal', kind: 'tab' },
  { id: 'si-departments', label: 'Phòng ban', crumb: 'Tra cứu thông tin học đường', icon: Building2, to: '/app/school-info?tab=departments', keywords: ['phòng đào tạo', 'phòng công tác sinh viên'], tone: 'teal', kind: 'tab' },
  { id: 'si-resources', label: 'Tài nguyên của trường', crumb: 'Tra cứu thông tin học đường', icon: Link2, to: '/app/school-info?tab=resources', keywords: ['liên kết', 'cổng thông tin'], tone: 'teal', kind: 'tab' },
  { id: 'upload', label: 'Tải lên tài liệu', crumb: 'Thao tác', icon: CloudUpload, to: '/app/upload', keywords: ['upload', 'đăng tài liệu', 'chia sẻ'], tone: 'blue', kind: 'action' },
  { id: 'vote-new', label: 'Tạo biểu quyết mới', crumb: 'Thao tác', icon: Vote, to: '/app/tools/votes/new', keywords: ['tạo bình chọn', 'hẹn họp', 'khảo sát mới'], tone: 'blue', kind: 'action' },
  { id: 'admin', label: 'Trang quản trị', crumb: 'Quản trị', icon: ShieldCheck, to: '/admin', keywords: ['admin', 'quản lý'], tone: 'rose', kind: 'page', staff: 'staff' },
  { id: 'admin-docs', label: 'Duyệt tài liệu', crumb: 'Quản trị', icon: Files, to: '/admin/documents', keywords: ['kiểm duyệt', 'tài liệu chờ'], tone: 'rose', kind: 'page', staff: 'staff' },
  { id: 'admin-decks', label: 'Bộ đề ôn tập', crumb: 'Quản trị', icon: Layers, to: '/admin/decks', keywords: ['sửa bộ đề'], tone: 'rose', kind: 'page', staff: 'staff' },
  { id: 'admin-lecturers', label: 'Giảng viên & cán bộ', crumb: 'Quản trị', icon: GraduationCap, to: '/admin/lecturers', keywords: ['quản lý giảng viên'], tone: 'rose', kind: 'page', staff: 'staff' },
  { id: 'admin-timetable', label: 'Thời khoá biểu (quản trị)', crumb: 'Quản trị', icon: CalendarDays, to: '/admin/timetable', keywords: ['tkb'], tone: 'rose', kind: 'page', staff: 'staff' },
  { id: 'admin-notices', label: 'Bảng tin học vụ (quản trị)', crumb: 'Quản trị', icon: Megaphone, to: '/admin/notices', keywords: ['đăng thông báo'], tone: 'rose', kind: 'page', staff: 'staff' },
  { id: 'admin-unis', label: 'Trường học', crumb: 'Quản trị', icon: Building2, to: '/admin/universities', keywords: ['đại học'], tone: 'rose', kind: 'page', staff: 'admin' },
  { id: 'admin-subjects', label: 'Môn học (quản trị)', crumb: 'Quản trị', icon: BookOpen, to: '/admin/subjects', keywords: [], tone: 'rose', kind: 'page', staff: 'admin' },
  { id: 'admin-users', label: 'Người dùng', crumb: 'Quản trị', icon: Users, to: '/admin/users', keywords: ['tài khoản', 'thành viên'], tone: 'rose', kind: 'page', staff: 'admin' },
  { id: 'admin-activity', label: 'Nhật ký thay đổi', crumb: 'Quản trị', icon: History, to: '/admin/activity', keywords: ['log', 'lịch sử'], tone: 'rose', kind: 'page', staff: 'staff' },
];

const TONE_MAP: Record<string, RegistryEntry['tone']> = { blue: 'blue', violet: 'violet', teal: 'teal', amber: 'amber', green: 'green', rose: 'rose' };

/** Every page, tool, tab and action the palette knows, for this person's role. */
export function searchRegistry(role: string | undefined): RegistryEntry[] {
  const staff = role === 'MODERATOR' || role === 'ADMIN';
  const tools: RegistryEntry[] = TOOLS.filter((t) => t.to).map((t) => ({
    id: `tool:${t.to}`,
    label: t.label,
    crumb: `Công cụ › ${GROUP_LABEL[t.group]}`,
    icon: t.icon,
    to: t.to!,
    keywords: [t.description, ...(TOOL_WORDS[t.to!] ?? [])],
    tone: TONE_MAP[t.tone] ?? 'blue',
    kind: 'tool',
  }));
  return [...PAGES.slice(0, 2), ...tools, ...PAGES.slice(2)].filter((e) => !e.staff || (e.staff === 'staff' ? staff : role === 'ADMIN'));
}

/** Shown before anything is typed. */
export const QUICK_ACTIONS = ['upload', 'vote-new', 'tool:/app/tools/gpa', 'tool:/app/timetable'];
export const POPULAR_SEARCHES = ['Đề thi cuối kỳ CSD201', 'SQL JOIN', 'Chia subnet', 'PRO192 practical'];
