/**
 * The guide's rules are written in English (adapted from gitmanual). The headings people see first are put into
 * Vietnamese here; longer explanations keep their original wording.
 */
const TITLES: Record<string, string> = {
  'Clone the repository': 'Tải mã nguồn về máy',
  'Install the required runtimes': 'Cài môi trường chạy cần thiết',
  'Start backing services': 'Bật các dịch vụ đi kèm',
  'Install dependencies': 'Cài thư viện phụ thuộc',
  'Configure environment variables': 'Cấu hình biến môi trường',
  'Set up the database / app': 'Thiết lập cơ sở dữ liệu / ứng dụng',
  'Run it': 'Chạy chương trình',
  'Run the tests': 'Chạy kiểm thử',
  'Build it': 'Build dự án',
  'Check it supports your device / system': 'Kiểm tra thiết bị / hệ điều hành được hỗ trợ',
  'Follow the README': 'Làm theo README',
};

export const viTitle = (t: string) => TITLES[t] ?? t;

const HEADLINES: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^Yes, it runs on (.+)$/, (m) => `Chạy được trên ${m[1]}`],
  [/^Yes, it's made for (.+)$/, (m) => `Được làm cho ${m[1]}`],
  [/^Yes, it installs on your (.+)$/, (m) => `Cài được trên ${m[1]} của bạn`],
  [/^Yes, with Docker on (.+)$/, (m) => `Chạy được bằng Docker trên ${m[1]}`],
  [/^Yes, start a project on (.+)$/, (m) => `Tạo được dự án trên ${m[1]}`],
  [/^Yes, as a library on (.+)$/, (m) => `Dùng được như thư viện trên ${m[1]}`],
  [/^Yes, with extra tools on (.+)$/, (m) => `Chạy được trên ${m[1]} (cần thêm công cụ)`],
  [/^Yes, on your Android device$/, () => 'Chạy được trên thiết bị Android'],
  [/^Not supported on (.+)$/, (m) => `Không hỗ trợ ${m[1]}`],
  [/^No (.+) version$/, (m) => `Chưa có bản cho ${m[1]}`],
  [/^Made for (.+) only$/, (m) => `Chỉ dành cho ${m[1]}`],
  [/^Probably (.+) only$/, (m) => `Có lẽ chỉ dành cho ${m[1]}`],
  [/^Made for Apple Silicon Macs$/, () => 'Dành cho Mac chip Apple'],
  [/^Depends on your device$/, () => 'Tùy thiết bị của bạn'],
  [/^Probably, from source$/, () => 'Có thể được, khi build từ mã nguồn'],
  [/^Maybe: follow the README's steps$/, () => 'Có thể: làm theo các bước trong README'],
  [/^Not sure yet$/, () => 'Chưa chắc chắn'],
  [/^Needs (.+)$/, (m) => `Cần ${m[1]}`],
];

export function viHeadline(h: string): string {
  for (const [re, fn] of HEADLINES) {
    const m = re.exec(h);
    if (m) return fn(m);
  }
  return h;
}

export const DIFFICULTY_VI: Record<string, string> = { Easy: 'Dễ', Moderate: 'Vừa', Involved: 'Nhiều bước' };
