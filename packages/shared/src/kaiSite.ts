/**
 * Every page of the student app with one line on what it is for. Kai's cloud model reads this
 * next to the help articles (kaiKb.ts) so it can point people to the right place by its real
 * name and address. Keep it in step with the menu in AppShell.
 */
export interface KaiPage {
  to: string;
  label: string;
  does: string;
}

export const KAI_SITE: KaiPage[] = [
  { to: '/app', label: 'Tổng quan', does: 'Trang đầu: thời gian học hôm nay, bảng xếp hạng thời gian học trong ngày, ai đang online, lối tắt tới các công cụ' },
  { to: '/app/library', label: 'Thư viện', does: 'Tìm, lọc và xem tài liệu theo môn: đề thi, slide, bài tập, giáo trình, ghi chép, đề cương' },
  { to: '/app/upload', label: 'Chia sẻ tài liệu', does: 'Đăng tài liệu (tệp hoặc liên kết) cho một môn' },
  { to: '/app/saved', label: 'Đã lưu', does: 'Tài liệu đã bấm lưu để xem sau' },
  { to: '/app/offline', label: 'Học ngoại tuyến', does: 'Tài liệu, bộ đề luyện tập và thời khoá biểu đã lưu trên máy để dùng khi không có mạng (bấm Lưu ngoại tuyến ở trang của chúng); dữ liệu được mã hoá và kiểm tra toàn vẹn, tiến độ luyện đề tự đồng bộ khi có mạng, đặt được mật khẩu kho' },
  { to: '/install', label: 'Cài Kaned lên điện thoại', does: 'Hướng dẫn từng bước cài Kaned lên iPhone, iPad (iOS 16.4 trở lên) và Android; cách xử lý khi không thấy thông báo' },
  { to: '/app/subjects', label: 'Môn học & điều kiện', does: 'Chương trình học theo ngành, tiến độ, nhập điểm từng môn, môn tiên quyết, trạng thái học được/đang học/đã qua' },
  { to: '/app/subjects/<MÃ MÔN>', label: 'Trang môn học', does: 'Thông tin một môn: số tín chỉ, độ khó, cơ cấu điểm, điều kiện qua môn, môn tiên quyết, Coursera, tài liệu' },
  { to: '/app/tools/gpa', label: 'Tính GPA', does: 'Quy đổi điểm hệ 10 sang điểm chữ và hệ 4, GPA theo kỳ, đặt GPA mục tiêu' },
  { to: '/app/tools/pathway', label: 'Lộ trình tốt nghiệp', does: 'Xếp các môn còn lại theo từng kỳ để tốt nghiệp đúng hạn' },
  { to: '/app/flashcards', label: 'Luyện đề', does: 'Bộ đề trắc nghiệm theo môn: luyện, lật thẻ, thi thử, thẻ đến hạn ôn lại' },
  { to: '/app/timetable', label: 'Thời khoá biểu', does: 'Lịch học, lịch thi và nhiệm vụ của lớp; nút Nhắc lịch để mỗi ngày nhận một thông báo gom lịch trong ngày (mặc định trước việc đầu tiên 20 phút, chọn được giờ khác)' },
  { to: '/app/school-info', label: 'Tra cứu thông tin học đường', does: 'Thông báo học vụ, giảng viên, cán bộ, phòng ban, tài nguyên của trường' },
  { to: '/app/vec', label: 'Phòng thi ảo', does: 'Thi trắc nghiệm và thực hành (PE) trực tuyến có giám sát, chấm tự động; giảng viên tạo phiên thi' },
  { to: '/app/tools/votes', label: 'Biểu quyết cộng đồng', does: 'Bình chọn, khảo sát nhanh, chọn giờ họp chung cho nhóm' },
  { to: '/app/tools/kagit', label: 'KaGit', does: 'Hướng dẫn cài và chạy một dự án GitHub trên Windows, macOS, Linux' },
  { to: '/app/tools/convert', label: 'Đổi định dạng tệp', does: 'Đổi ảnh (HEIC, JPG, PNG, WEBP), PDF, Word, Excel, PowerPoint, văn bản, phụ đề, video, âm thanh sang định dạng khác; nén, đổi cỡ, cắt, xoay ảnh; nén PDF; cắt đoạn video; lấy lời thoại trong video, tệp tiếng (tiếng Việt, tiếng Anh) thành TXT, Word, Markdown hoặc phụ đề .srt. Chọn định dạng trên vòng tròn, xử lý ngay trên máy, không gửi tệp đi. Chưa đổi được .doc, .xls, .ppt đời cũ' },
  { to: '/app/tools/pdf', label: 'Công cụ PDF', does: 'Ghép, tách, xoay, sắp xếp trang PDF, chuyển ảnh thành PDF, nén PDF, xuất PDF ra ảnh, Word, PowerPoint, chữ, chạy ngay trên máy' },
  { to: '/app/tools/ocr', label: 'Chuyển đổi ảnh', does: 'Lấy chữ tiếng Việt, tiếng Anh từ ảnh chụp; tải tiện ích Chrome/Edge chuyển link đề trên FuExam thành file bộ đề .md' },
  { to: '/app/tools/transcript', label: 'Video thành lời thoại', does: 'Nghe lại, sửa từng câu và dịch lời thoại. Chuyển video hoặc tệp tiếng (mp4, mov, webm, mp3, m4a, wav) tiếng Việt, tiếng Anh thành lời thoại, tải về .md hoặc .txt, dịch Anh – Việt; nhận dạng ngay trên máy, bản đã chuyển tự xoá sau 1 ngày' },
  { to: '/app/tools/citation', label: 'Trích dẫn', does: 'Tạo tài liệu tham khảo APA 7, IEEE từ DOI hoặc BibTeX' },
  { to: '/app/tools/whiteboard', label: 'Bảng trắng', does: 'Vẽ sơ đồ, ghi chú tay, tự lưu trên máy' },
  { to: '/app/shrine', label: 'Cầu nguyện', does: 'Thắp hương ở Miếu Qua Môn, gửi lời nguyện, xin quẻ xăm (cho vui, lấy tinh thần trước kỳ thi)' },
  { to: '/app/profile', label: 'Hồ sơ', does: 'Thông tin cá nhân, trường, ngành, mã số sinh viên; tạo mã giới thiệu 5 ký tự (dùng 1 lần, 5 phút) để bạn bè xác thực tài khoản Kaned' },
  { to: '/app/settings', label: 'Cài đặt', does: 'Tài khoản, mật khẩu, đăng nhập bằng tài khoản ngoài, hiệu ứng' },
];

/** Signing up: who can join and how an account is verified. */
export const KAI_ACCOUNT_RULES = `Tài khoản sinh viên phải qua 2 lớp xác thực trước khi dùng Kaned:
1. Chọn trường và nhập mã số sinh viên; Kaned đối chiếu với danh sách sinh viên của trường, khớp thì tự điền hồ sơ.
2. Nhập mã Kaned 5 ký tự (chữ và số) do một người đã dùng Kaned tạo trong Hồ sơ của họ, hoặc do admin cấp. Mã dùng 1 lần, hết hạn sau 5 phút. Không có ai để xin mã thì liên hệ admin để được duyệt tay.`;
