/**
 * Every word of /onboarding, in one place. The wording was given as-is: change it here, never in the JSX.
 * Bump CONSENT_VERSION (packages/shared/src/domain.ts) when step 2 changes, so everyone reads it again.
 */
export const ONBOARDING_EMAIL = 'Wtskane@gmail.com';

export const STEP1 = {
  title: 'Chào bạn',
  paragraphs: [
    'Xin chào bạn, mình là Kaned, hiện đang là sinh viên năm cuối tại Trường Đại học FPT Cần Thơ.',
    'Mình xây dựng website này với mong muốn tạo nên một không gian học tập hoàn toàn phi lợi nhuận, nơi các bạn có thể tìm thấy sự hỗ trợ, sẻ chia và đồng hành trên hành trình phát triển bản thân.',
    'Mình hiểu rằng không phải ai cũng có đủ điều kiện, kiến thức hay một người đồng hành để cùng tháo gỡ những khó khăn trong quá trình học tập. Vì vậy, mình hy vọng nền tảng này sẽ trở thành một người bạn đồng hành đáng tin cậy, giúp các bạn có thêm động lực, tự tin và không còn cảm thấy đơn độc trên hành trình của mình.',
  ],
  /** Shown with the address as a mailto link and a copy button. */
  emailLead: 'Bạn có thể liên hệ với mình qua email:',
  closing: 'Cảm ơn bạn đã ghé thăm. Hãy cùng mình bắt đầu nhé!',
  button: 'Bắt đầu',
} as const;

export const STEP2 = {
  title: 'Lưu ý và quyền riêng tư',
  sections: [
    {
      heading: 'LƯU Ý VỀ TÍNH CHÍNH XÁC CỦA TÀI LIỆU',
      paragraphs: [
        'Các tài liệu và thông tin được chia sẻ trên nền tảng này được tổng hợp, chọn lọc từ nhiều nguồn khác nhau. Vì vậy, trong một số trường hợp, nội dung có thể chưa hoàn toàn chính xác, không còn phù hợp hoặc đã lỗi thời.',
        'Đặc biệt, những thông tin liên quan đến môn học, chương trình đào tạo, học kỳ và các quy định học vụ có thể thay đổi theo từng thời điểm. Bạn vui lòng chủ động đối chiếu với thông báo chính thức từ nhà trường và xác nhận lại với Mentor hoặc giảng viên phụ trách lớp để đảm bảo thông tin được cập nhật và chính xác nhất.',
        'Cảm ơn bạn đã thấu hiểu và sử dụng tài liệu với tinh thần chủ động, có chọn lọc.',
      ],
    },
    {
      heading: 'THÔNG TIN VÀ QUYỀN RIÊNG TƯ CỦA BẠN',
      paragraphs: [
        'Nhằm không ngừng phát triển nền tảng, nâng cao chất lượng dịch vụ và cải thiện trải nghiệm người dùng, chúng tôi có thể thu thập và sử dụng một số thông tin do bạn cung cấp để phục vụ quá trình phát triển website, nghiên cứu và cải tiến các tính năng AI.',
        'Bạn có thể chủ động cung cấp thêm thông tin cá nhân và học tập, bao gồm: trường đại học, địa chỉ email, mã số sinh viên, kết quả học tập và các dữ liệu liên quan khác.',
        'Để bảo đảm an toàn và hỗ trợ khi có sự cố, Kaned ghi lại hoạt động của bạn trên website: trang đã xem, từ khoá đã tìm, câu hỏi gửi Kai và cách bạn dùng các công cụ (thao tác, tên và dung lượng tệp), không ghi nội dung tệp, văn bản hay bản vẽ. Kết quả của các công cụ chỉ lưu tối đa 3 ngày, biểu quyết lưu 7 ngày, sau đó bị xoá vĩnh viễn.',
        'Những thông tin này sẽ giúp hệ thống hiểu rõ hơn về nhu cầu, bối cảnh học tập của bạn, từ đó đưa ra những nội dung hỗ trợ và đề xuất phù hợp hơn.',
        'Lưu ý: Bạn chỉ nên cung cấp những thông tin mà bạn cảm thấy thoải mái khi chia sẻ.',
      ],
    },
  ],
  checkbox: 'Tôi đã đọc, hiểu và đồng ý với những lưu ý trên.',
  decline: 'Tôi không đồng ý và muốn quay lại.',
  next: 'Tiếp tục',
  lockedHint: 'Cuộn xuống cuối để tiếp tục',
  declineConfirmTitle: 'Bạn không đồng ý với các lưu ý?',
  declineConfirmBody: 'Bạn sẽ quay lại trang đăng nhập. Tài khoản vừa tạo và chưa có dữ liệu sẽ được xoá.',
  declineConfirm: 'Không đồng ý',
  declineCancel: 'Đọc lại',
} as const;

export const STEP3 = {
  title: 'Chào mừng',
  heading: 'CHÀO MỪNG BẠN ĐẾN VỚI HỆ SINH THÁI HỌC TẬP',
  paragraphs: [
    'Đây là một hệ sinh thái học tập khép kín, được xây dựng với nhiều tính năng tương tác, công cụ hỗ trợ và tài nguyên hữu ích nhằm đồng hành cùng bạn trong suốt quá trình học tập.',
    'Để có được trải nghiệm tốt nhất, bạn hãy dành chút thời gian khám phá các tính năng hiện có và chủ động hoàn thiện thông tin cá nhân cũng như hồ sơ học tập của mình. Những thông tin này sẽ giúp hệ thống hiểu rõ hơn về nhu cầu, định hướng và tình hình học tập của bạn, từ đó đưa ra những hỗ trợ phù hợp và thiết thực hơn.',
    'Hy vọng rằng nền tảng này sẽ trở thành một người bạn đồng hành hữu ích, giúp bạn tự tin hơn, tiến bộ hơn và vững bước trên hành trình học tập của mình.',
  ],
  closing: 'Cảm ơn bạn đã tin tưởng và lựa chọn đồng hành cùng chúng mình. Chúc bạn có một hành trình trải nghiệm thật ý nghĩa!',
  button: 'Bắt đầu khám phá',
  tiles: ['Thư viện', 'Luyện đề', 'Tính GPA', 'Thời khóa biểu', 'Tra cứu thông tin học đường', 'Biểu quyết cộng đồng'],
} as const;

/** Small texts around the steps. */
export const UI = {
  author: 'Kaned · sinh viên năm cuối, Trường Đại học FPT Cần Thơ',
  copy: 'Sao chép',
  copied: 'Đã sao chép',
  stepOf: (n: number) => `Bước ${n} / 3`,
  retry: 'Thử lại',
  failed: 'Chưa kết nối được máy chủ. Bạn vẫn ở bước này, thử lại sau giây lát.',
  stale: 'Nội dung lưu ý vừa được cập nhật. Hãy đọc lại bản mới.',
  deletedNotice: 'Bạn đã hủy tạo tài khoản. Bạn có thể quay lại bất cứ lúc nào.',
  authNote: 'Tài khoản mới sẽ xem vài lưu ý ngắn trước khi vào Kaned.',
} as const;
