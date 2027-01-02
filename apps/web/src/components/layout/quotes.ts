/** Lines about learning for the bar across the top of the page; one is picked at random per pass. */
export const QUOTES: ReadonlyArray<readonly [text: string, author: string]> = [
  ['Học tập là ngọn lửa duy nhất có thể cháy mãi mãi trong tâm hồn một con người.', 'Albert Einstein'],
  ['Học tập không bao giờ làm chúng ta tồi tệ hơn. Nó chỉ làm chúng ta trở nên tốt hơn và thông minh hơn.', 'Shigeru Miyamoto'],
  ['Cuộc sống là một quyển sách và những người không học hỏi chỉ đọc một trang.', 'Saint Augustine'],
  ['Học tập không chỉ giúp chúng ta sống, mà còn giúp chúng ta sống ý nghĩa.', 'Malala Yousafzai'],
  ['Con đường đến thành công là con đường của sự học tập, sự phát triển và không ngừng cố gắng.', 'Oprah Winfrey'],
  ['Công việc của học tập không phải là nhận biết cái gì đó mới, mà là làm cho chúng ta trở thành người mới.', 'John C. Maxwell'],
  ['Tri thức là sức mạnh. Học tập là cánh cửa mở ra thế giới mới.', 'Malcolm X'],
  ['Người học tập không bao giờ là người già, vì họ luôn giữ tâm trạng trẻ trung bằng cách giữ lấy đứa trẻ bên trong mình.', 'Henry Ford'],
  ['Học tập là cách bạn lớn lên, trở nên mạnh mẽ, và truyền cảm hứng cho người khác.', 'Michelle Obama'],
  ['Sự hiểu biết chưa bao giờ là một gánh nặng. Nó là chiếc chìa khóa mở cánh cửa cho sự tự do.', 'Harry S. Truman'],
  ['Học tập không bao giờ kết thúc.', 'Leonardo da Vinci'],
  ['Sự học tập không chỉ là chuẩn bị cho cuộc sống, mà là cuộc sống chính nó.', 'John Dewey'],
  ['Học tập không phải là làm việc cho một bằng cấp, mà là việc luyện tập tâm hồn để bạn trở thành người tốt hơn.', 'Michelle Obama'],
  ['Học tập không phải là điểm đến, mà là hành trình.', 'Zig Ziglar'],
  ['Nếu bạn ngừng học, bạn ngừng phát triển.', 'Loretta Young'],
  ['Sự học tập không phải là đọc nhiều, mà là hiểu nhiều.', 'Elbert Hubbard'],
  ['Sự học tập luôn tạo ra cơ hội. Đừng bao giờ ngừng học.', "Anthony J. D'Angelo"],
  ['Tôi không bao giờ ngừng học. Học hỏi, thay đổi, và phát triển.', 'Arnold Schwarzenegger'],
  ['Sự học tập liên quan đến việc mở rộng tâm hồn của bạn và khám phá thế giới.', 'Debbi Fields'],
  ['Không có giáo dục nào tốt hơn việc học hỏi từ trải nghiệm.', 'Khuyết danh'],
  ['Học tập có thể thay đổi cuộc sống của bạn. Bạn không cần phải là người trẻ để học hỏi và phát triển.', 'Arnold Schwarzenegger'],
  ['Sự học tập không bao giờ quá muộn, và bạn không bao giờ quá già để thay đổi bản thân mình.', 'Khuyết danh'],
  ['Học tập không giới hạn trong thời gian và không có giới hạn đối tượng.', 'Franklin D. Roosevelt'],
  ['Sự học tập là nguồn gốc của mọi thành tựu và thành công trong cuộc sống.', 'Albert Einstein'],
  ['Học tập là món quà mà bạn có thể tặng cho mình.', 'Goldie Hawn'],
  ['Sự học tập không bao giờ lãng phí thời gian.', 'Khuyết danh'],
  ['Học tập không chỉ về việc đọc sách, mà còn về việc trải nghiệm cuộc sống và học hỏi từ nó.', 'Richard Branson'],
  ['Sự học tập là con đường đến sự tự do.', 'Oprah Winfrey'],
  ['Học tập là một việc làm liên tục, mà không có điểm đến cuối cùng.', 'Napoleon Hill'],
  ['Sự học tập giúp bạn mở rộng tư duy và mở cửa cho cơ hội trong tương lai.', 'Malcolm X'],
  ['Học vấn do người siêng năng đạt được, tài sản do người tinh tế sở hữu, quyền lợi do người dũng cảm nắm giữ, thiên đường do người lương thiện xây dựng.', 'Franklin'],
  ['Hiền dữ đâu phải do tính sẵn, phần nhiều do giáo dục mà nên.', 'Hồ Chí Minh'],
  ['Học tập là hạt giống của kiến thức, kiến thức là hạt giống của hạnh phúc.', 'Ngạn ngữ Gruzia'],
  ['Giáo dục là vũ khí mạnh nhất mà người ta có thể sử dụng để thay đổi cả thế giới.', 'Nelson Mandela'],
  ['Đọc sách không bằng suy ngẫm. Học trường không hơn được trường đời.', 'Immanuel Kant'],
  ['Cần phải lựa chọn một cách nghiêm ngặt xem nên học gì và không nên học gì.', 'Lev Tolstoy'],
  ['Học không biết chán, dạy người không biết mỏi.', 'Khổng Tử'],
  ['Sự ngu dốt, hơn hẳn cả sự ở không, mới là mẹ của tất cả các thói xấu. Định mệnh của các thế hệ tương lai nằm ở trong nền giáo dục khôn ngoan, một nền giáo dục cần phải phổ cập để có thể có ích lợi.', 'L. E. Landon, Ethel Churchill'],
  ['Nhà trường chỉ cho chúng ta chiếc chìa khóa tri thức, học trong cuộc sống là công việc cả đời.', 'Bill Gates'],
];

/** A random index that differs from the last one shown, among the lines that `fits` lets through (the shortest when none does). */
export function nextQuote(prev: number | null, fits: (text: string) => boolean = () => true): number {
  const can = QUOTES.flatMap(([text], i) => (i !== prev && fits(text) ? [i] : []));
  if (can.length) return can[Math.floor(Math.random() * can.length)]!;
  return QUOTES.reduce((best, [text], i) => (text.length < QUOTES[best]![0].length ? i : best), 0);
}
