/**
 * The fortune slips of Miếu Qua Môn. Nothing here is made up: each slip is a real old saying, either a classical
 * line in Hán (shown with its Hán-Việt reading, its plain sense and where it comes from) or a Vietnamese ca dao
 * couplet in lục bát, with a word of advice for exam season that follows from what the saying means. All kind;
 * the lowest only asks for a little more care or effort. A device draws each slip once before any repeats.
 */

export type FortuneGrade = 'Thượng thượng' | 'Thượng cát' | 'Trung cát' | 'Tiểu cát' | 'Bình an';

export interface Fortune {
  n: number;
  grade: FortuneGrade;
  /** The two lines as read: the Hán-Việt reading of a classical line, or the ca dao itself. */
  verse: [string, string];
  /** The classical line in Hán, when there is one. */
  han?: [string, string];
  /** What the classical line says, in plain Vietnamese. */
  meaning?: string;
  /** Where the saying comes from. */
  source: string;
  advice: string;
}

type Slip = Omit<Fortune, 'n'>;
const CA_DAO = 'Ca dao';

const SLIPS: Slip[] = [
  // ── Thượng thượng ───────────────────────────────────────────────
  {
    grade: 'Thượng thượng',
    han: ['春風得意馬蹄疾', '一日看盡長安花'],
    verse: ['Xuân phong đắc ý mã đề tật', 'Nhất nhật khán tận Trường An hoa'],
    meaning: 'Gió xuân đắc ý, vó ngựa phi nhanh; một ngày ngắm hết hoa Trường An. Niềm vui của người vừa thi đỗ.',
    source: 'Mạnh Giao, Đăng khoa hậu',
    advice: 'Quẻ đỗ đạt: kỳ thi này có tin vui. Vẫn đọc kỹ từng câu và soát bài trước khi nộp để niềm vui trọn vẹn.',
  },
  {
    grade: 'Thượng thượng',
    han: ['長風破浪會有時', '直掛雲帆濟滄海'],
    verse: ['Trường phong phá lãng hội hữu thời', 'Trực quải vân phàm tế thương hải'],
    meaning: 'Rồi sẽ có lúc cưỡi gió dài phá sóng, giương thẳng cánh buồm mây vượt biển xanh.',
    source: 'Lý Bạch, Hành lộ nan',
    advice: 'Thời cơ đã tới. Mạnh dạn chọn câu khó, đề tài lớn: sóng to đến mấy, bạn cũng đủ sức vượt.',
  },
  {
    grade: 'Thượng thượng',
    han: ['會當凌絕頂', '一覽眾山小'],
    verse: ['Hội đương lăng tuyệt đỉnh', 'Nhất lãm chúng sơn tiểu'],
    meaning: 'Rồi sẽ lên tới đỉnh cao nhất, nhìn xuống thấy muôn núi đều nhỏ.',
    source: 'Đỗ Phủ, Vọng Nhạc',
    advice: 'Điểm cao nằm trong tầm tay. Phần cơ bản đã chắc thì dành thêm thời gian cho câu nâng cao.',
  },
  {
    grade: 'Thượng thượng',
    han: ['精誠所至', '金石為開'],
    verse: ['Tinh thành sở chí', 'Kim thạch vi khai'],
    meaning: 'Lòng thành đến đâu, vàng đá cũng phải mở ra.',
    source: 'Thành ngữ Hán, gốc từ Hậu Hán thư',
    advice: 'Lòng thành và công sức của bạn sẽ được đền đáp. Giữ đúng nhịp ôn như hiện tại, đừng đổi cách vào phút chót.',
  },
  {
    grade: 'Thượng thượng',
    han: ['天行健', '君子以自強不息'],
    verse: ['Thiên hành kiện', 'Quân tử dĩ tự cường bất tức'],
    meaning: 'Trời vận hành mạnh mẽ; người quân tử theo đó tự cường, không ngừng nghỉ.',
    source: 'Kinh Dịch, quẻ Càn',
    advice: 'Vận đang mạnh như quẻ Càn. Dồn sức giải quyết môn khó nhất trước, các môn còn lại sẽ nhẹ hẳn.',
  },
  // ── Thượng cát ─────────────────────────────────────────────────
  {
    grade: 'Thượng cát',
    han: ['欲窮千里目', '更上一層樓'],
    verse: ['Dục cùng thiên lý mục', 'Cánh thướng nhất tầng lâu'],
    meaning: 'Muốn nhìn xa tận nghìn dặm, hãy lên thêm một tầng lầu.',
    source: 'Vương Chi Hoán, Đăng Quán Tước lâu',
    advice: 'Bạn đã vững, chỉ cần lên thêm một bậc: làm thêm một đề khó hơn mức đang quen.',
  },
  {
    grade: 'Thượng cát',
    han: ['寶劍鋒從磨礪出', '梅花香自苦寒來'],
    verse: ['Bảo kiếm phong tòng ma lệ xuất', 'Mai hoa hương tự khổ hàn lai'],
    meaning: 'Gươm quý sắc bén là nhờ mài giũa; hoa mai thơm là nhờ qua giá rét.',
    source: 'Cảnh thế hiền văn',
    advice: 'Những buổi ôn vất vả đang mài sắc bạn. Đừng bỏ dở lúc này, quả ngọt ở ngay phía trước.',
  },
  {
    grade: 'Thượng cát',
    han: ['書山有路勤為徑', '學海無涯苦作舟'],
    verse: ['Thư sơn hữu lộ cần vi kính', 'Học hải vô nhai khổ tác chu'],
    meaning: 'Núi sách có đường, chăm chỉ là lối đi; biển học không bờ, chịu khó làm thuyền.',
    source: 'Câu đối khuyến học, tương truyền của Hàn Dũ',
    advice: 'Không có đường tắt nhưng có lối đi: mỗi ngày đều đặn một phần, đều quan trọng hơn nhiều.',
  },
  {
    grade: 'Thượng cát',
    han: ['溫故而知新', '可以為師矣'],
    verse: ['Ôn cố nhi tri tân', 'Khả dĩ vi sư hĩ'],
    meaning: 'Ôn lại điều cũ mà hiểu ra điều mới, thì có thể làm thầy người khác.',
    source: 'Luận ngữ, Vi chính',
    advice: 'Làm lại các đề cũ, bạn sẽ thấy cách giải mới. Thử giảng lại một chương cho bạn bè.',
  },
  {
    grade: 'Thượng cát',
    han: ['山重水複疑無路', '柳暗花明又一村'],
    verse: ['Sơn trùng thủy phục nghi vô lộ', 'Liễu ám hoa minh hựu nhất thôn'],
    meaning: 'Núi trùng sông lớp ngỡ đã hết đường, qua bóng liễu sắc hoa lại hiện ra một làng.',
    source: 'Lục Du, Du Sơn Tây thôn',
    advice: 'Chỗ bế tắc sắp mở. Đổi cách học, xem một bài giảng khác hay vẽ sơ đồ, lối ra sẽ hiện.',
  },
  {
    grade: 'Thượng cát',
    han: ['好雨知時節', '當春乃發生'],
    verse: ['Hảo vũ tri thời tiết', 'Đương xuân nãi phát sinh'],
    meaning: 'Mưa lành biết thời tiết, vừa đúng mùa xuân thì đổ xuống.',
    source: 'Đỗ Phủ, Xuân dạ hỉ vũ',
    advice: 'Sự giúp đỡ sẽ tới đúng lúc bạn cần. Chủ động hỏi thầy cô, anh chị khoá trên ngay tuần này.',
  },
  {
    grade: 'Thượng cát',
    han: ['苟日新', '日日新，又日新'],
    verse: ['Cẩu nhật tân', 'Nhật nhật tân, hựu nhật tân'],
    meaning: 'Nếu một ngày đổi mới được, thì ngày ngày đổi mới, lại càng mới thêm.',
    source: 'Đại học',
    advice: 'Mỗi ngày tiến một chút là đủ: trước khi ngủ, ghi lại một điều mới học được trong ngày.',
  },
  {
    grade: 'Thượng cát',
    han: ['讀書破萬卷', '下筆如有神'],
    verse: ['Độc thư phá vạn quyển', 'Hạ bút như hữu thần'],
    meaning: 'Đọc sách nát vạn cuốn, đặt bút viết như có thần.',
    source: 'Đỗ Phủ, Phụng tặng Vi tả thừa trượng',
    advice: 'Bạn đã đọc đủ nhiều, giờ là lúc luyện viết: tự trả lời câu tự luận có bấm giờ.',
  },
  {
    grade: 'Thượng cát',
    han: ['有志者', '事竟成'],
    verse: ['Hữu chí giả', 'Sự cánh thành'],
    meaning: 'Người có chí thì việc rốt cuộc sẽ thành.',
    source: 'Hậu Hán thư, Cảnh Yểm truyện',
    advice: 'Đặt một mục tiêu điểm cụ thể cho môn này và viết lên chỗ bàn học. Chí đã có, việc sẽ thành.',
  },
  {
    grade: 'Thượng cát',
    verse: ['Cơm cha áo mẹ chữ thầy', 'Gắng công mà học có ngày thành danh'],
    source: CA_DAO,
    advice: 'Nhớ ơn những người nuôi dạy và giúp bạn học. Gắng thêm chút nữa, ngày thành danh không xa.',
  },
  {
    grade: 'Thượng cát',
    verse: ['Ngọc kia chuốt mãi cũng tròn', 'Sắt kia mài mãi cũng còn nên kim'],
    source: CA_DAO,
    advice: 'Kiên trì luyện đề: không có bài khó nào mài mãi mà không thông.',
  },
  {
    grade: 'Thượng cát',
    verse: ['Chẳng tham ruộng cả ao liền', 'Tham về cái bút cái nghiên anh đồ'],
    source: CA_DAO,
    advice: 'Con chữ là vốn quý nhất. Thời gian bạn dành cho việc học lúc này là khoản đầu tư xứng đáng.',
  },
  {
    grade: 'Thượng cát',
    verse: ['Nước lã mà vã nên hồ', 'Tay không mà nổi cơ đồ mới ngoan'],
    source: CA_DAO,
    advice: 'Bắt đầu từ con số không cũng chẳng sao. Từng bước nhỏ, tự tay bạn sẽ dựng nên tất cả.',
  },
  {
    grade: 'Thượng cát',
    verse: ['Đi cho biết đó biết đây', 'Ở nhà với mẹ biết ngày nào khôn'],
    source: CA_DAO,
    advice: 'Kỳ thực tập, OJT hay một cuộc thi ngoài trường đều đáng thử: đi nhiều thì học được nhiều.',
  },
  // ── Trung cát ──────────────────────────────────────────────────
  {
    grade: 'Trung cát',
    han: ['千里之行', '始於足下'],
    verse: ['Thiên lý chi hành', 'Thủy ư túc hạ'],
    meaning: 'Đường đi nghìn dặm bắt đầu từ ngay dưới chân.',
    source: 'Lão Tử, Đạo đức kinh',
    advice: 'Đừng ngợp vì khối lượng còn lại. Bắt đầu ngay hôm nay với một chương nhỏ nhất.',
  },
  {
    grade: 'Trung cát',
    han: ['不積跬步，無以至千里', '不積小流，無以成江海'],
    verse: ['Bất tích khuể bộ, vô dĩ chí thiên lý', 'Bất tích tiểu lưu, vô dĩ thành giang hải'],
    meaning: 'Không góp từng nửa bước thì không tới được nghìn dặm; không gom dòng nhỏ thì không thành sông biển.',
    source: 'Tuân Tử, Khuyến học',
    advice: 'Mỗi ngày mười câu trắc nghiệm hay một trang ghi chú, cuối kỳ bạn sẽ thấy khác hẳn.',
  },
  {
    grade: 'Trung cát',
    han: ['學而時習之', '不亦說乎'],
    verse: ['Học nhi thời tập chi', 'Bất diệc duyệt hồ'],
    meaning: 'Học rồi thường xuyên ôn luyện, chẳng phải là điều vui sao.',
    source: 'Luận ngữ, Học nhi',
    advice: 'Ôn lại theo nhịp giãn dần: sau một ngày, ba ngày, rồi một tuần. Kiến thức sẽ ở lại lâu.',
  },
  {
    grade: 'Trung cát',
    han: ['學而不思則罔', '思而不學則殆'],
    verse: ['Học nhi bất tư tắc võng', 'Tư nhi bất học tắc đãi'],
    meaning: 'Học mà không suy nghĩ thì mờ mịt; nghĩ mà không học thì nguy.',
    source: 'Luận ngữ, Vi chính',
    advice: 'Đừng chỉ học thuộc. Sau mỗi phần, tự hỏi “vì sao” và tìm một ví dụ áp dụng.',
  },
  {
    grade: 'Trung cát',
    han: ['知之為知之，不知為不知', '是知也'],
    verse: ['Tri chi vi tri chi, bất tri vi bất tri', 'Thị tri dã'],
    meaning: 'Biết thì nói là biết, không biết thì nói là không biết, thế mới thật là biết.',
    source: 'Luận ngữ, Vi chính',
    advice: 'Chỗ nào chưa hiểu, hỏi ngay thầy cô hoặc bạn. Thành thật với mình là cách học nhanh nhất.',
  },
  {
    grade: 'Trung cát',
    han: ['三人行', '必有我師焉'],
    verse: ['Tam nhân hành', 'Tất hữu ngã sư yên'],
    meaning: 'Ba người cùng đi, ắt có người là thầy của ta.',
    source: 'Luận ngữ, Thuật nhi',
    advice: 'Học nhóm sẽ giúp bạn. Nhờ một bạn vững môn này ngồi cùng ôn một buổi.',
  },
  {
    grade: 'Trung cát',
    han: ['玉不琢，不成器', '人不學，不知道'],
    verse: ['Ngọc bất trác, bất thành khí', 'Nhân bất học, bất tri đạo'],
    meaning: 'Ngọc không mài giũa thì không thành đồ quý; người không học thì không hiểu đạo lý.',
    source: 'Lễ ký, Học ký',
    advice: 'Bạn có tố chất, chỉ cần mài thêm: chọn ra phần yếu nhất và luyện riêng phần đó.',
  },
  {
    grade: 'Trung cát',
    han: ['野火燒不盡', '春風吹又生'],
    verse: ['Dã hỏa thiêu bất tận', 'Xuân phong xuy hựu sinh'],
    meaning: 'Lửa đồng thiêu chẳng hết, gió xuân thổi cỏ lại mọc.',
    source: 'Bạch Cư Dị, Phú đắc cổ nguyên thảo tống biệt',
    advice: 'Từng trượt môn không phải dấu chấm hết. Học lại lần này, bạn sẽ vững hơn lần trước.',
  },
  {
    grade: 'Trung cát',
    han: ['繩鋸木斷', '水滴石穿'],
    verse: ['Thằng cứ mộc đoạn', 'Thủy tích thạch xuyên'],
    meaning: 'Dây cưa mãi gỗ cũng đứt, nước nhỏ giọt mãi đá cũng mòn thủng.',
    source: 'La Đại Kinh, Hạc lâm ngọc lộ',
    advice: 'Môn khó cứ chia nhỏ ra ôn mỗi ngày một ít. Đều đặn sẽ xuyên qua được.',
  },
  {
    grade: 'Trung cát',
    han: ['行遠必自邇', '登高必自卑'],
    verse: ['Hành viễn tất tự nhĩ', 'Đăng cao tất tự ti'],
    meaning: 'Đi xa phải bắt đầu từ chỗ gần; lên cao phải bắt đầu từ chỗ thấp.',
    source: 'Trung dung',
    advice: 'Nắm chắc kiến thức nền trước, rồi hãy tới câu khó.',
  },
  {
    grade: 'Trung cát',
    han: ['路漫漫其修遠兮', '吾將上下而求索'],
    verse: ['Lộ mạn mạn kỳ tu viễn hề', 'Ngô tương thượng hạ nhi cầu sách'],
    meaning: 'Đường dằng dặc mà xa xôi, ta sẽ lên xuống tìm tòi cho tới cùng.',
    source: 'Khuất Nguyên, Ly tao',
    advice: 'Đồ án, khoá luận còn dài: chia mốc từng tuần và tìm thêm tài liệu tham khảo ngay từ bây giờ.',
  },
  {
    grade: 'Trung cát',
    han: ['紙上得來終覺淺', '絕知此事要躬行'],
    verse: ['Chỉ thượng đắc lai chung giác thiển', 'Tuyệt tri thử sự yếu cung hành'],
    meaning: 'Điều học trên giấy rốt cuộc vẫn nông; muốn hiểu thấu việc gì phải tự tay làm.',
    source: 'Lục Du, Đông dạ độc thư thị tử Duật',
    advice: 'Với môn thực hành, tự làm lại bài lab từ đầu thay vì chỉ đọc lời giải.',
  },
  {
    grade: 'Trung cát',
    verse: ['Muốn sang thì bắc cầu Kiều', 'Muốn con hay chữ thì yêu lấy thầy'],
    source: CA_DAO,
    advice: 'Tranh thủ giờ hỏi đáp với giảng viên: một câu hỏi đúng lúc tiết kiệm cả buổi tự mò.',
  },
  {
    grade: 'Trung cát',
    verse: ['Một cây làm chẳng nên non', 'Ba cây chụm lại nên hòn núi cao'],
    source: CA_DAO,
    advice: 'Học nhóm, làm đồ án nhóm và chia việc rõ ràng, cả nhóm sẽ cùng đi xa.',
  },
  {
    grade: 'Trung cát',
    verse: ['Ai ơi đã quyết thì hành', 'Đã đan thì lận tròn vành mới thôi'],
    source: CA_DAO,
    advice: 'Kế hoạch đã đặt thì làm tới cùng: hoàn thành nốt bộ đề đang làm dở.',
  },
  {
    grade: 'Trung cát',
    verse: ['Ai ơi giữ chí cho bền', 'Dù ai xoay hướng đổi nền mặc ai'],
    source: CA_DAO,
    advice: 'Đừng xao lòng vì người khác học khác mình. Giữ cách học hợp với bạn.',
  },
  {
    grade: 'Trung cát',
    verse: ['Tốt gỗ hơn tốt nước sơn', 'Xấu người đẹp nết còn hơn đẹp người'],
    source: CA_DAO,
    advice: 'Hiểu thật quý hơn thuộc vẹt. Học để làm được, không chỉ để qua môn.',
  },
  {
    grade: 'Trung cát',
    verse: ['Trông cho chân cứng đá mềm', 'Trời êm bể lặng mới yên tấm lòng'],
    source: CA_DAO,
    advice: 'Đã làm hết sức thì bình tâm chờ kết quả. Ngủ đủ, ăn uống điều độ.',
  },
  // ── Tiểu cát ───────────────────────────────────────────────────
  {
    grade: 'Tiểu cát',
    han: ['欲速則不達', '見小利則大事不成'],
    verse: ['Dục tốc tắc bất đạt', 'Kiến tiểu lợi tắc đại sự bất thành'],
    meaning: 'Muốn nhanh thì lại không tới; ham lợi nhỏ thì việc lớn không thành.',
    source: 'Luận ngữ, Tử Lộ',
    advice: 'Đừng vội. Làm bài chậm mà chắc, đọc kỹ đề để khỏi mất điểm vì sơ suất.',
  },
  {
    grade: 'Tiểu cát',
    han: ['少壯不努力', '老大徒傷悲'],
    verse: ['Thiếu tráng bất nỗ lực', 'Lão đại đồ thương bi'],
    meaning: 'Lúc trẻ khoẻ không gắng sức, về già chỉ còn buồn thương.',
    source: 'Nhạc phủ đời Hán, Trường ca hành',
    advice: 'Đừng để dồn tới sát ngày thi. Lập lịch ôn và bắt đầu ngay từ tuần này.',
  },
  {
    grade: 'Tiểu cát',
    han: ['一寸光陰一寸金', '寸金難買寸光陰'],
    verse: ['Nhất thốn quang âm nhất thốn kim', 'Thốn kim nan mãi thốn quang âm'],
    meaning: 'Một tấc thời gian là một tấc vàng; tấc vàng khó mua được tấc thời gian.',
    source: 'Tăng quảng hiền văn',
    advice: 'Giữ thời gian cho việc học: tắt thông báo điện thoại và ôn theo từng khối 25 phút.',
  },
  {
    grade: 'Tiểu cát',
    han: ['滿招損', '謙受益'],
    verse: ['Mãn chiêu tổn', 'Khiêm thụ ích'],
    meaning: 'Tự mãn thì chuốc thiệt hại, khiêm tốn thì được lợi ích.',
    source: 'Thượng thư, Đại Vũ mô',
    advice: 'Đừng chủ quan với môn tưởng là dễ. Làm thử một đề để chắc mình thật sự nắm.',
  },
  {
    grade: 'Tiểu cát',
    han: ['業精於勤，荒於嬉', '行成於思，毀於隨'],
    verse: ['Nghiệp tinh ư cần, hoang ư hi', 'Hành thành ư tư, hủy ư tùy'],
    meaning: 'Việc học giỏi nhờ chăm, bỏ phí vì ham chơi; việc làm nên nhờ suy nghĩ, hỏng vì tuỳ tiện.',
    source: 'Hàn Dũ, Tiến học giải',
    advice: 'Bớt lướt mạng trong giờ ôn, và học theo kế hoạch thay vì tuỳ hứng.',
  },
  {
    grade: 'Tiểu cát',
    han: ['黑髮不知勤學早', '白首方悔讀書遲'],
    verse: ['Hắc phát bất tri cần học tảo', 'Bạch thủ phương hối độc thư trì'],
    meaning: 'Tóc còn xanh không biết sớm chăm học, đến bạc đầu mới hối đọc sách muộn.',
    source: 'Nhan Chân Khanh, Khuyến học',
    advice: 'Vẫn còn kịp: bắt đầu ôn từ hôm nay, đừng đợi tuần cuối.',
  },
  {
    grade: 'Tiểu cát',
    verse: ['Đi đâu mà vội mà vàng', 'Mà vấp phải đá mà quàng phải dây'],
    source: CA_DAO,
    advice: 'Đọc đề chậm lại một nhịp, gạch chân từ khoá trước khi chọn đáp án.',
  },
  {
    grade: 'Tiểu cát',
    verse: ['Trăm năm bia đá thì mòn', 'Nghìn năm bia miệng vẫn còn trơ trơ'],
    source: CA_DAO,
    advice: 'Làm bài bằng sức mình: điểm số rồi qua, tiếng trung thực thì ở lại.',
  },
  {
    grade: 'Tiểu cát',
    verse: ['Có làm thì mới có ăn', 'Không dưng ai dễ mang phần đến cho'],
    source: CA_DAO,
    advice: 'Không có điểm cho không: làm đủ bài tập và nộp đúng hạn.',
  },
  // ── Bình an ────────────────────────────────────────────────────
  {
    grade: 'Bình an',
    han: ['塞翁失馬', '焉知非福'],
    verse: ['Tái ông thất mã', 'Yên tri phi phúc'],
    meaning: 'Ông lão nơi biên ải mất ngựa, biết đâu lại chẳng phải là phúc.',
    source: 'Thành ngữ, theo chuyện trong Hoài Nam Tử',
    advice: 'Điểm chưa như ý chưa chắc đã xấu: nó chỉ đúng chỗ cần sửa. Xem lại bài sai để lần sau chắc hơn.',
  },
  {
    grade: 'Bình an',
    han: ['失之東隅', '收之桑榆'],
    verse: ['Thất chi đông ngung', 'Thu chi tang du'],
    meaning: 'Mất ở góc đông lúc sáng, lại được ở bóng dâu du lúc chiều.',
    source: 'Hậu Hán thư, Phùng Dị truyện',
    advice: 'Bài kiểm tra trước chưa tốt thì bài cuối kỳ gỡ lại. Vẫn còn kịp.',
  },
  {
    grade: 'Bình an',
    han: ['大方無隅', '大器晚成'],
    verse: ['Đại phương vô ngung', 'Đại khí vãn thành'],
    meaning: 'Hình vuông thật lớn thì không thấy góc; đồ quý lớn thì thành muộn.',
    source: 'Lão Tử, Đạo đức kinh',
    advice: 'Bạn có thể đến chậm hơn người khác, nhưng chắc. Đừng so sánh, cứ đi đều.',
  },
  {
    grade: 'Bình an',
    han: ['平時不燒香', '臨時抱佛腳'],
    verse: ['Bình thời bất thiêu hương', 'Lâm thời bão Phật cước'],
    meaning: 'Ngày thường chẳng thắp hương, đến lúc gấp mới ôm chân Phật.',
    source: 'Tục ngữ',
    advice: 'Miếu mở cửa quanh năm, nhưng ôn bài cũng nên đều quanh năm nhé. Chia lịch ôn mỗi tuần từ hôm nay.',
  },
  {
    grade: 'Bình an',
    han: ['落紅不是無情物', '化作春泥更護花'],
    verse: ['Lạc hồng bất thị vô tình vật', 'Hóa tác xuân nê cánh hộ hoa'],
    meaning: 'Cánh hoa rơi chẳng phải vật vô tình, hoá thành bùn xuân lại vun cho hoa.',
    source: 'Cung Tự Trân, Kỷ Hợi tạp thi',
    advice: 'Chia sẻ tài liệu, giảng bài cho bạn khoá sau: cái cho đi sẽ quay lại nuôi chính việc học của bạn.',
  },
  {
    grade: 'Bình an',
    verse: ['Dù ai nói ngả nói nghiêng', 'Lòng ta vẫn vững như kiềng ba chân'],
    source: CA_DAO,
    advice: 'Tin đồn đề, tin đồn điểm cứ để đó. Bạn chỉ cần vững phần mình đã ôn.',
  },
  {
    grade: 'Bình an',
    verse: ['Lời nói chẳng mất tiền mua', 'Lựa lời mà nói cho vừa lòng nhau'],
    source: CA_DAO,
    advice: 'Thuyết trình, phỏng vấn, làm việc nhóm: nói rõ ràng và nhẹ nhàng, việc sẽ suôn sẻ.',
  },
  {
    grade: 'Bình an',
    verse: ['Trăng mờ còn tỏ hơn sao', 'Dẫu rằng núi lở còn cao hơn đồi'],
    source: CA_DAO,
    advice: 'Lần này có thể chưa phải tốt nhất, nhưng nền tảng của bạn vẫn vững. Đừng nản.',
  },
  {
    grade: 'Bình an',
    verse: ['Con ơi muốn nên thân người', 'Lắng tai nghe lấy những lời mẹ cha'],
    source: CA_DAO,
    advice: 'Lắng nghe góp ý của thầy cô và gia đình: một lời khuyên đúng lúc có thể đổi cả kỳ học.',
  },
  {
    grade: 'Bình an',
    verse: ['Ai ơi bưng bát cơm đầy', 'Dẻo thơm một hạt đắng cay muôn phần'],
    source: CA_DAO,
    advice: 'Thành quả nào cũng đi từ công sức. Trân trọng từng buổi học hôm nay.',
  },
];

export const FORTUNES: Fortune[] = SLIPS.map((slip, i) => ({ n: i + 1, ...slip }));

const DRAWN = 'kd.shrine.drawn';

/** A slip this device has not drawn yet; once all are out, the tube is shaken anew. */
export function drawFortune(): Fortune {
  let drawn: number[] = [];
  try {
    drawn = JSON.parse(localStorage.getItem(DRAWN) ?? '[]');
    if (!Array.isArray(drawn)) drawn = [];
  } catch {
    drawn = [];
  }
  let left = FORTUNES.filter((f) => !drawn.includes(f.n));
  if (!left.length) {
    drawn = [];
    left = FORTUNES;
  }
  const pick = left[Math.floor(Math.random() * left.length)]!;
  try {
    localStorage.setItem(DRAWN, JSON.stringify([...drawn, pick.n]));
  } catch {
    /* storage blocked: a repeat is possible, nothing worse */
  }
  return pick;
}

/** How high each grade stands, for the seal's colour. */
export const GRADE_TONE: Record<FortuneGrade, string> = {
  'Thượng thượng': '#B3261E',
  'Thượng cát': '#C2410C',
  'Trung cát': '#A16207',
  'Tiểu cát': '#4D7C0F',
  'Bình an': '#0F766E',
};
