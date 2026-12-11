/**
 * The fortune slips of Miếu Qua Môn: sixty, each a lục bát couplet and a word of advice for
 * exam season. All kind; the lowest only asks for a little more effort. A device draws each
 * slip once before any repeats (see `drawFortune`).
 */

export type FortuneGrade = 'Thượng thượng' | 'Thượng cát' | 'Trung cát' | 'Tiểu cát' | 'Bình an';

export interface Fortune {
  n: number;
  grade: FortuneGrade;
  verse: [string, string];
  advice: string;
}

const RAW: Array<[FortuneGrade, string, string, string]> = [
  ['Thượng thượng', 'Trời quang mây tạnh đường xa', 'Bút nghiên vững chí ắt là thành công', 'Quẻ rất tốt. Giữ nhịp ôn như hiện tại, ngủ đủ đêm trước ngày thi là đủ.'],
  ['Thượng thượng', 'Cá chép vượt sóng long môn', 'Một phen gắng sức, vàng son đợi chờ', 'Đề khó cũng đừng ngại, bạn đã chuẩn bị đủ. Làm câu chắc trước, câu khó sau.'],
  ['Thượng thượng', 'Hoa mai nở giữa ngày xuân', 'Điểm cao rạng rỡ, tin mừng sang trang', 'Tin vui đang tới gần. Xem lại số báo danh, giờ và phòng thi cho thật chắc.'],
  ['Thượng thượng', 'Thuyền xuôi gió thuận buồm căng', 'Bao ngày công sức nay đầy khoang thuyền', 'Thời điểm thuận lợi: làm lại một đề cũ có bấm giờ để giữ phong độ.'],
  ['Thượng thượng', 'Rồng mây gặp hội gió lành', 'Công danh rộng mở, học hành hanh thông', 'Vận học đang lên. Giảng lại bài cho bạn bè cũng là cách để bạn nhớ lâu hơn.'],
  ['Thượng thượng', 'Trăng rằm soi sáng đường đi', 'Mười phân vẹn mười, môn thi qua rồi', 'Quẻ thượng thượng. Chỉ cần đừng chủ quan: đọc kỹ đề từng câu là chắc.'],
  ['Thượng cát', 'Đèn khuya chưa tắt bên song', 'Công phu chẳng phụ tấm lòng người chăm', 'Những đêm ôn bài sẽ được đền đáp. Nhớ cho mắt nghỉ mỗi giờ một lần.'],
  ['Thượng cát', 'Nước chảy đá mòn có ngày', 'Chăm ôn từng chút, chắc tay lúc làm', 'Chia nhỏ phần còn lại, mỗi ngày một chương là kịp.'],
  ['Thượng cát', 'Gió đông đưa nhẹ cánh diều', 'Bài nào cũng hiểu, chẳng điều chi lo', 'Hiểu bản chất hơn học thuộc lòng. Thử tự giảng lại một chương thành tiếng.'],
  ['Thượng cát', 'Cây ngay chẳng sợ chết đứng', 'Bài làm trung thực, điểm cũng vững vàng', 'Làm bằng sức mình, kết quả sẽ xứng đáng với bạn.'],
  ['Thượng cát', 'Mưa xuân thấm đất xanh chồi', 'Kiến thức gom lại thành đồi thành non', 'Ôn lại những câu từng làm sai: đó là phần điểm dễ lấy nhất.'],
  ['Thượng cát', 'Ngựa hay bền sức đường dài', 'Giữ hơi đều bước, chẳng ai bằng mình', 'Đừng thức trắng đêm cuối. Sức bền quan trọng hơn nước rút.'],
  ['Thượng cát', 'Lúa vàng trĩu hạt cuối mùa', 'Bao ngày vun xới giờ vừa được công', 'Mùa gặt đã tới. Vẽ lại sơ đồ ý chính của cả môn trên một trang giấy.'],
  ['Thượng cát', 'Sông dài có lúc quanh co', 'Qua cơn ghềnh thác, bến bờ đợi ta', 'Đoạn khó sắp qua. Chỗ nào còn vướng, hỏi thầy cô hoặc bạn ngay hôm nay.'],
  ['Thượng cát', 'Bút sa gà chết đừng lo', 'Viết rõ từng ý, chấm cho điểm lành', 'Trình bày sạch, gạch chân ý chính: người chấm đọc dễ, điểm cũng dễ hơn.'],
  ['Thượng cát', 'Hạc vàng bay giữa trời xanh', 'Tâm an trí sáng, bài thành như mơ', 'Giữ bình tĩnh. Hít thở sâu ba lần trước khi lật đề.'],
  ['Thượng cát', 'Sen thơm nở giữa đầm sâu', 'Gian nan qua hết, trước sau vẹn toàn', 'Áp lực rồi sẽ qua. Bạn vững vàng hơn bạn nghĩ.'],
  ['Thượng cát', 'Đường xa bước nhỏ mà đều', 'Tới nơi vẫn kịp, chẳng nhiều gian nan', 'Lập lịch ôn theo từng giờ và làm đúng như lịch là tới đích.'],
  ['Thượng cát', 'Ong cần hút nhụy trăm hoa', 'Mật thơm ngọt lịm ấy là phần ai', 'Sự siêng năng đang thành quả ngọt. Cứ thế mà đi tiếp.'],
  ['Thượng cát', 'Nắng mai rọi xuống hiên nhà', 'Tin vui sắp đến, ắt là đỗ cao', 'Chuẩn bị giấy tờ, bút, máy tính từ tối hôm trước cho yên tâm.'],
  ['Thượng cát', 'Một cây làm chẳng nên non', 'Rủ thêm bạn học, điểm còn cao hơn', 'Một buổi học nhóm trước ngày thi sẽ lấp chỗ bạn còn thiếu.'],
  ['Thượng cát', 'Gươm mài sắc bén mới đi', 'Mài thêm đề cũ, thi gì cũng qua', 'Làm thêm hai đề cũ, bấm giờ như thi thật.'],
  ['Thượng cát', 'Trăng non rồi sẽ tròn đầy', 'Chương nào còn khuyết, ôn ngay kịp mà', 'Chương bạn đang ngại nhất chính là chương nên ôn trước.'],
  ['Thượng cát', 'Mây tan trời lại trong xanh', 'Bao điều rối rắm hoá thành dễ thôi', 'Viết ra những khái niệm còn rối, rồi tra lại từng cái một.'],
  ['Trung cát', 'Ôn thêm một chương nữa thôi', 'Vững vàng rồi hẵng nghỉ ngơi đêm này', 'Ôn thêm một chương nữa là vững, đừng ngủ sớm quá.'],
  ['Trung cát', 'Nửa đường chớ vội dừng chân', 'Gắng thêm chút nữa, mười phần chắc ăn', 'Bạn đã đi được hơn nửa chặng. Đừng bỏ dở phần ôn tập.'],
  ['Trung cát', 'Gió lay cành trúc chẳng nghiêng', 'Giữ lòng bình thản, ưu phiền tự tan', 'Lo lắng là chuyện thường. Một giấc ngủ đủ sẽ giúp bạn bình tĩnh hơn.'],
  ['Trung cát', 'Thuyền nan qua khúc sông sâu', 'Chèo đều tay lái, trước sau tới bờ', 'Giữ nhịp ôn đều, đừng dồn hết vào đêm cuối.'],
  ['Trung cát', 'Hoa đào chớm nụ chưa khoe', 'Thêm vài ngày nắng là hoa rộ cành', 'Kiến thức còn đang thấm. Ôn lại sau một ngày, bạn sẽ nhớ chắc hơn.'],
  ['Trung cát', 'Đèn treo trước gió lung lay', 'Che tay giữ lửa, sáng ngay đường về', 'Tạm xa mạng xã hội vài ngày để giữ sự tập trung.'],
  ['Trung cát', 'Cửa trên khép, cửa dưới mở', 'Đường này chưa thấu, rẽ qua lối gần', 'Câu nào bí thì bỏ qua làm câu khác, lát nữa quay lại.'],
  ['Trung cát', 'Mây che nửa mặt trăng rằm', 'Chờ mây trôi hết, sáng trăng lại tròn', 'Có một phần bạn chưa chắc. Xem lại slide của chương đó tối nay.'],
  ['Trung cát', 'Cánh cò bay lả bờ ao', 'Siêng thì có bữa, lười nào ai cho', 'Học 25 phút, nghỉ 5 phút, lặp lại bốn lần rồi nghỉ dài.'],
  ['Trung cát', 'Giếng sâu múc nước nhọc nhằn', 'Gàu lên nước mát, công tay chẳng hoài', 'Bài khó nhưng làm được. Đọc kỹ ví dụ mẫu trước khi tự làm.'],
  ['Trung cát', 'Đường quen chớ tưởng là dễ', 'Cẩn thận từng bước kẻo về tay không', 'Phần tự tin nhất cũng nên lướt lại một lượt, tránh sai vì chủ quan.'],
  ['Trung cát', 'Hạt mầm ủ kín trong đêm', 'Sáng ra đã thấy lá mềm vươn cao', 'Ngủ sau khi ôn giúp đầu óc ghi nhớ. Đừng thức quá khuya.'],
  ['Trung cát', 'Gió nồm thổi nhẹ qua sân', 'Việc to hoá nhỏ, chia phần mà ôn', 'Chia đề cương thành phần nhỏ, xong phần nào đánh dấu phần đó.'],
  ['Trung cát', 'Tre già măng mọc xanh tươi', 'Hỏi người đi trước, học người đã qua', 'Hỏi anh chị khoá trên kinh nghiệm thi môn này.'],
  ['Trung cát', 'Chim non tập cánh đầu ngày', 'Rơi đôi ba lượt, bay ngay lưng trời', 'Sai lúc luyện tập là điều tốt: sai bây giờ để đúng lúc thi.'],
  ['Trung cát', 'Bếp hồng đỏ lửa canh khuya', 'Nồi cơm sắp chín, chớ lìa bếp ra', 'Bạn sắp tới đích rồi, đừng dừng lại giữa chừng.'],
  ['Trung cát', 'Trời chiều mưa nắng thất thường', 'Mang theo ô sẵn, dọc đường chẳng lo', 'Chuẩn bị dự phòng: pin máy tính, bút thêm, và đến sớm mười lăm phút.'],
  ['Trung cát', 'Gương trong lau bụi mỗi ngày', 'Kiến thức ôn lại, đổi thay rõ ràng', 'Ôn lặp lại cách quãng hiệu quả hơn học một lần thật lâu.'],
  ['Trung cát', 'Nước ròng rồi lại nước lên', 'Điểm thi lên xuống, vững bền là hơn', 'Một bài chưa tốt không quyết định cả môn. Dồn sức cho bài kế tiếp.'],
  ['Trung cát', 'Thong dong dạo bước vườn đào', 'Học mà vui vẻ, điểm nào chẳng qua', 'Tự thưởng một món ngon sau mỗi buổi ôn trọn vẹn.'],
  ['Tiểu cát', 'Cành mai còn ít hoa thưa', 'Chăm vun thêm gốc thì vừa kịp xuân', 'Còn vài lỗ hổng kiến thức. Ghi thành danh sách và lấp dần từng chỗ.'],
  ['Tiểu cát', 'Đường mòn cỏ mọc ngang chân', 'Phát quang từng đoạn, dần dần lối thông', 'Ôn lại từ đầu những phần đã quên, đừng nhảy cóc.'],
  ['Tiểu cát', 'Thuyền neo bến cũ chờ triều', 'Kiên tâm đợi gió, rồi thì ra khơi', 'Kết quả cần thời gian. Cứ ôn đều tay, đừng nản lòng.'],
  ['Tiểu cát', 'Trăng mờ sau dải mây đen', 'Thắp thêm ngọn nến soi đèn mà đi', 'Tìm thêm tài liệu dễ hiểu hơn cho chương khó trong Thư viện Kaned.'],
  ['Tiểu cát', 'Ruộng khô chờ nước mưa về', 'Tự đào mương nhỏ, chớ hề ngồi trông', 'Đừng đợi có hứng mới học. Bắt đầu mười phút thôi, hứng sẽ tới.'],
  ['Tiểu cát', 'Cầu tre lắt lẻo gập ghềnh', 'Bước chậm mà chắc, chông chênh qua rồi', 'Làm chậm mà đúng hơn nhanh mà sai. Soát lại bài trước khi nộp.'],
  ['Tiểu cát', 'Lửa nhỏ để lâu cũng nồng', 'Mỗi ngày một ít, ắt không phụ người', 'Mỗi ngày ba mươi phút đều đặn, đừng bỏ ngày nào.'],
  ['Tiểu cát', 'Nụ hồng còn ẩn gai xanh', 'Cẩn thận chỗ bẫy, bài thành vẹn nguyên', 'Đọc kỹ những chữ "không", "sai", "ngoại trừ" trong đề trắc nghiệm.'],
  ['Tiểu cát', 'Đồi cao chưa tới lưng chừng', 'Nghỉ chân uống nước rồi đừng quay lui', 'Mệt thì nghỉ ngắn rồi học tiếp, đừng bỏ cuộc.'],
  ['Tiểu cát', 'Lưới thưa cá lọt mất nhiều', 'Vá thêm mắt lưới, sớm chiều đầy khoang', 'Bạn đang bỏ sót kiến thức. Làm lại các câu sai trong phần Luyện đề.'],
  ['Bình an', 'Bình an là phúc trên đời', 'Thi xong rồi lại vui chơi mấy hồi', 'Kết quả nào cũng chỉ là một bước. Giữ sức khoẻ là trên hết.'],
  ['Bình an', 'Sáng ra uống chén trà xanh', 'Lòng thanh trí tỉnh, bài thành ý hay', 'Ăn sáng đầy đủ trước giờ thi, đừng để bụng đói.'],
  ['Bình an', 'Ngồi yên nghe tiếng chuông chùa', 'Bao nhiêu lo lắng gió đưa đi rồi', 'Ngồi yên, thở chậm năm phút trước khi vào phòng thi.'],
  ['Bình an', 'Hiền lành ở với mọi người', 'Bạn bè giúp đỡ, nụ cười theo sau', 'Chia sẻ tài liệu cho bạn cùng lớp, phúc lành sẽ quay về.'],
  ['Bình an', 'Gió hiu hiu thổi đầu làng', 'Việc gì đến sẽ nhẹ nhàng qua thôi', 'Đừng so mình với người khác. Làm tốt phần của mình là đủ.'],
  ['Bình an', 'Đêm nay ngủ một giấc tròn', 'Mai thi tỉnh táo, điểm còn hơn mơ', 'Ngủ đủ bảy tiếng trước ngày thi đáng giá hơn ôn thêm một giờ.'],
];

export const FORTUNES: Fortune[] = RAW.map(([grade, a, b, advice], i) => ({ n: i + 1, grade, verse: [a, b], advice }));

const DRAWN = 'kd.shrine.drawn';

/** A slip this device has not drawn yet; once all sixty are out, the tube is shaken anew. */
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
