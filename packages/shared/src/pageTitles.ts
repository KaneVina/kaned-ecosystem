/**
 * Browser tab titles: "<Page> · Kaned" for every route, names as in the menu. Detail pages add the entity name once
 * it has loaded; until then (or on an error) the page name shows, never "undefined".
 */
export const SITE_TITLE = 'Kaned Ecosystem';

/** Most specific first. ":x" matches one path segment, "*" the rest. */
export const ROUTE_TITLES: [string, string][] = [
  ['/login', 'Đăng nhập'],
  ['/register', 'Đăng ký'],
  ['/auth/callback', 'Đăng nhập'],
  ['/onboarding', 'Chào mừng'],
  ['/welcome', 'Hoàn thiện hồ sơ'],
  ['/install', 'Cài Kaned lên điện thoại'],
  ['/mieu', 'Cầu nguyện'],
  ['/m/:slug', 'Biểu quyết cộng đồng'],
  ['/vec/paper/*', 'Đề thi'],
  ['/app/vec/room/*', 'Phòng thi ảo'],
  ['/app', 'Tổng quan'],
  ['/app/library', 'Thư viện'],
  ['/app/library/:id', 'Thư viện'],
  ['/app/upload', 'Tải lên tài liệu'],
  ['/app/subjects', 'Môn học'],
  ['/app/subjects/:code', 'Môn học'],
  ['/app/tools/gpa', 'Tính GPA'],
  ['/app/timetable', 'Thời khoá biểu'],
  ['/app/tools/pathway', 'Lộ trình tốt nghiệp'],
  ['/app/tools/convert', 'Đổi định dạng tệp'],
  ['/app/tools/pdf', 'Công cụ PDF'],
  ['/app/tools/ocr', 'Chuyển đổi ảnh'],
  ['/app/tools/transcript', 'Video thành lời thoại'],
  ['/app/tools/citation', 'Trích dẫn'],
  ['/app/tools/whiteboard', 'Bảng trắng'],
  ['/app/tools/kagit', 'KaGit'],
  ['/app/tools/api', 'Kaned API'],
  ['/app/tools/votes/new', 'Tạo biểu quyết'],
  ['/app/tools/votes/:id/edit', 'Sửa biểu quyết'],
  ['/app/tools/votes', 'Biểu quyết cộng đồng'],
  ['/app/flashcards', 'Luyện đề'],
  ['/app/flashcards/*', 'Luyện đề'],
  ['/app/school-info', 'Tra cứu thông tin học đường'],
  ['/app/school-info/lecturers/:id', 'Tra cứu thông tin học đường'],
  ['/app/vec', 'Phòng thi ảo'],
  ['/app/vec/*', 'Phòng thi ảo'],
  ['/app/saved', 'Đã lưu'],
  ['/app/offline', 'Học ngoại tuyến'],
  ['/app/offline/:id', 'Học ngoại tuyến'],
  ['/app/profile', 'Hồ sơ'],
  ['/app/settings', 'Cài đặt'],
  ['/admin', 'Quản trị'],
  ['/admin/documents', 'Tài liệu · Quản trị'],
  ['/admin/decks', 'Bộ đề ôn tập · Quản trị'],
  ['/admin/lecturers', 'Giảng viên & cán bộ · Quản trị'],
  ['/admin/timetable', 'Thời khoá biểu · Quản trị'],
  ['/admin/notices', 'Bảng tin học vụ · Quản trị'],
  ['/admin/universities', 'Trường học · Quản trị'],
  ['/admin/universities/:id', 'Trường học · Quản trị'],
  ['/admin/subjects', 'Môn học · Quản trị'],
  ['/admin/subjects/:id', 'Môn học · Quản trị'],
  ['/admin/curriculum', 'Chương trình đào tạo · Quản trị'],
  ['/admin/curriculum/:id', 'Chương trình đào tạo · Quản trị'],
  ['/admin/users', 'Người dùng · Quản trị'],
  ['/admin/users/:id', 'Người dùng · Quản trị'],
  ['/admin/grades', 'Điểm sinh viên · Quản trị'],
  ['/admin/activity', 'Nhật ký thay đổi · Quản trị'],
  ['/admin/shrine', 'Lời nguyện · Quản trị'],
  ['/admin/*', 'Quản trị'],
];

function matches(pattern: string, path: string): boolean {
  const p = pattern.split('/').filter(Boolean);
  const s = path.split('/').filter(Boolean);
  for (let i = 0; i < p.length; i++) {
    if (p[i] === '*') return s.length > i;
    if (i >= s.length) return false;
    if (!p[i]!.startsWith(':') && p[i] !== s[i]) return false;
  }
  return p.length === s.length;
}

/** The page name for a path, or null for unknown paths (the site title then). */
export function routeTitle(pathname: string): string | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return null;
  return ROUTE_TITLES.find(([p]) => matches(p, path))?.[1] ?? null;
}

/** "<entity> · <page> · Kaned", "<page> · Kaned" or the site title. Empty or "undefined" names are ignored. */
export function pageTitle(pathname: string, entity?: string | null): string {
  const page = routeTitle(pathname);
  const name = entity && entity.trim() && !/^(undefined|null)$/.test(entity.trim()) ? entity.trim() : null;
  if (name && page) return `${name} · ${page.split(' · ')[0]} · Kaned`;
  if (name) return `${name} · Kaned`;
  return page ? `${page} · Kaned` : SITE_TITLE;
}
