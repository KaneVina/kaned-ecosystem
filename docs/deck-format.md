# Định dạng bộ đề Kaned (.md)

Mỗi bộ đề ôn tập trong mục **Thẻ ghi nhớ** là một file văn bản Markdown. Viết bằng Notepad, VS Code hay bất kỳ trình soạn thảo nào; đẩy lên GitHub vẫn đọc được bình thường. Nhập vào Kaned ở **Quản trị → Bộ đề ôn tập → Nhập bộ đề**; Kaned kiểm tra file và báo lỗi kèm số dòng trước khi lưu.

## Phần đầu file

```
---
môn: MLN122
tên: Ôn thi cuối kỳ MLN122
mô tả: 526 câu trắc nghiệm, có mẹo nhớ.
---
```

`môn` là mã môn: Kaned tự chọn đúng môn khi mã đó chỉ có ở một trường.

## Chương

`# Chương 3: Giá trị thặng dư` mở một chương. Mọi câu và mẹo phía dưới thuộc chương đó cho tới tiêu đề `#` tiếp theo. File không có chương cũng được.

## Câu hỏi

```
## Câu 12
Đâu KHÔNG phải là chức năng của KTCT Mác – Lênin?
- [ ] Nhận thức
- [ ] Tư tưởng
- [x] Giáo dục
> Ghi chú: 4 chức năng: nhận thức, thực tiễn, tư tưởng, phương pháp luận.
> Đề khác: Chức năng khoa học
> Hỏi cách khác: Ai ví thị trường là "bàn tay vô hình"? → Adam Smith
> Lưu ý đáp án: Bộ đề chọn khác giáo trình vì …
Mẹo: 5
Dễ nhầm: 8, 9
```

| Dòng | Ý nghĩa |
|---|---|
| `## Câu 12` | Mở câu 12. Bỏ số thì Kaned tự đánh số tiếp theo. |
| `## Câu 12.1` | Kiểu hỏi khác của câu 12. |
| `- [ ]` / `- [x]` | Phương án sai / đúng. Nhiều `[x]` là câu nhiều đáp án. Tối đa 8 phương án. |
| `> Gợi ý:` | Hiện khi người học bấm “Gợi ý”, trước khi trả lời. |
| `> Giải thích:` | Vì sao đáp án đúng, hiện sau khi trả lời. |
| `> Ghi chú:` | Ghi chú thêm, hiện sau khi trả lời. |
| `> Đề khác:` | Có đề dùng đáp án khác. |
| `> Hỏi cách khác: câu hỏi → đáp án` | Cùng ý, hỏi theo cách khác. |
| `> Lưu ý đáp án:` | Đáp án của đề khác giáo trình. Luôn hiện cho người học. |
| `Mẹo: 4, 7` | Các mẹo dùng cho câu này. |
| `Dễ nhầm: 8, 9` | Các câu gần giống nhưng khác đáp án. |

Code trong câu hỏi đặt giữa hai dòng ```` ``` ```` (ví dụ ```` ```dart ````), thụt lề được giữ nguyên. Trong câu, phương án và giải thích, `` `chữ` `` hiện dạng code.

### Quy ước câu đúng/sai và điền khuyết

- **Câu đúng/sai**: luôn bắt đầu bằng `True or False:`, rồi đến mệnh đề cần xét; hai phương án là `True` và `False`.

  ```
  ## Câu 15
  True or False: A Project is defined as being unique and temporary, with an undefined start and finish.
  - [ ] True
  - [x] False
  ```

- **Câu điền khuyết**: chỗ trống luôn viết bằng 5 dấu gạch dưới `_____` (không dùng `...`, `…`, `___` hay `( )`).

  ```
  ## Câu 16
  The _____ is the document that formally authorizes a project.
  - [x] Project charter
  - [ ] Scope statement
  ```

### Câu có bảng số liệu

Đề có bảng (bảng trạng thái, danh sách hoạt động, bảng chi phí…) thì **chép đủ bảng vào câu hỏi** dưới dạng bảng markdown, đặt giữa câu hỏi và các phương án. Không bỏ bảng, không nhét bảng vào phương án, không viết bảng thành một dòng chữ.

```
## Câu 192
A project manager … Based on the information provided, what is the actual cost of the project?

| Task Name | Start Date | End Date | Planned Value | Actual Cost | Percent Complete |
|---|---|---|---|---|---|
| Define | 8/1 | 8/31 | $1,000.00 | $1,200.00 | 100% |
| Measure | 9/1 | 9/30 | $3,000.00 | $2,900.00 | 100% |
| Analyze | 10/1 | 10/31 | $5,000.00 | $3,900.00 | 75% |
- [ ] AC = $9,000
- [x] AC = $8,000
```

- Mỗi hàng một dòng, bắt đầu và kết thúc bằng `|`; hàng đầu là tiêu đề cột, hàng thứ hai là `|---|---|…` (số `---` bằng số cột).
- Chép **mọi** hàng và cột như trong đề, kể cả ô trống (ghi `-` hoặc `$ -`), giữ nguyên đơn vị và con số.
- Đề là sơ đồ hoặc biểu đồ (network diagram, Gantt) thì chuyển thành bảng có đủ dữ liệu để tự tính: ví dụ `| Activity | Duration | Predecessor |` cho sơ đồ mạng, `| Side | Planned day | Status | Actual cost |` cho biểu đồ tiến độ.
- Câu tính toán: phần `> Giải thích:` ghi công thức, thế số từ bảng rồi ra kết quả.

Câu có phương án kiểu "Tất cả các phương án trên", "Cả A và B" được giữ nguyên thứ tự khi người học bật xáo đáp án.

## Mẹo nhớ

```
## Mẹo 5: 4 chức năng của KTCT Mác – Lênin
**Nhận thức – Thực tiễn – Tư tưởng – Phương pháp luận**. Không có chức năng "giáo dục".

Vận dụng quy luật để điều chỉnh chính sách → chức năng **thực tiễn**.
```

Đoạn cách nhau bằng một dòng trống, `**chữ đậm**` cho từ khoá, dòng bắt đầu bằng `- ` thành danh sách.

## Câu chỉ khác nhau một chữ

Hai câu giống nhau gần hết, chỉ khác một chữ mà khác đáp án, là chỗ người học dễ nhầm nhất:

```
## Mẹo 30: Project hay Product quality
Gặp **product** → True, gặp **project** → False.

## Câu 211
[SP26_B10][SU23_B10] True or False: Project quality focuses on the goods and services.
- [x] False
- [ ] True
Mẹo: 30
Dễ nhầm: 212

## Câu 212
True or False: Product quality focuses on the goods and services.
- [x] True
- [ ] False
Mẹo: 30
Dễ nhầm: 211
```

- Mẹo chỉ thẳng chữ khác nhau và đáp án theo chữ đó (`Gặp **product** → True, gặp **project** → False`), không giảng lại cả câu.
- Cả hai câu ghi `Mẹo:` số mẹo đó, và **mỗi câu ghi câu kia** ở `Dễ nhầm:`: câu product hiện câu project bên dưới, câu project hiện câu product.

## Mã kỳ thi và câu trùng

Mã kỳ đặt trước câu hỏi: `[SP26_B10][SU23_B10] True or False: …`. Mỗi mã là một lần câu đó ra đề (Kaned hiện “Ra 2 lần”).

- Câu ra lại ở kỳ khác mà **giống y** câu hỏi, phương án và đáp án, chỉ đổi thứ tự phương án: **không tạo câu mới**, chỉ thêm mã kỳ vào trước câu đã có.
- Soát trùng trước khi xong. Câu nào giống hệt một câu khác (chỉ khác thứ tự phương án) thì:
  1. Xoá câu đó, gộp mã kỳ của nó vào câu giữ lại.
  2. Chuyển dòng `Mẹo:` và `Dễ nhầm:` của nó sang câu giữ lại.
  3. Đánh lại số các câu phía sau cho liền.
  4. Sửa mọi chỗ dùng số câu: `Dễ nhầm:` (số câu bị xoá đổi thành số câu giữ lại), `## Câu n.1`, chữ “câu n” trong mẹo và ghi chú, số câu trong `mô tả:`.
  5. Mẹo không còn câu nào dùng thì xoá và đánh lại số mẹo, sửa các dòng `Mẹo:` theo.

Khi nhập file, Kaned cảnh báo kèm số dòng cho câu trùng hoàn toàn và cho cặp câu chỉ khác một chữ mà chưa ghi `Dễ nhầm` cho nhau.

## Thi thực hành (PE)

Phần PE nằm cuối cùng file, như một chương tên **PE**:

~~~
# PE: Thi thực hành

## Đề 1: Ứng dụng quản lý sách
[SU26_B10]
Nội dung đề…

## Câu 501
Yêu cầu 1: …
Lời giải:
```dart
…
```
> Giải thích: …
Mẹo: 60
~~~

`## Đề n: tên` mở một đề; mọi `## Câu` bên dưới thuộc đề đó và luôn hiện kèm đề khi học. Câu không có phương án là câu tự luận, bắt buộc có `Lời giải:`. Hướng dẫn đầy đủ (đưa được cho AI soạn): [deck-format-pe.md](deck-format-pe.md).

## Chuyển từ file HTML ôn thi cũ

`python3 scripts/html2deck.py "file-on-thi.html" decks/MON.kaned.md` đọc `window.__DATA__` của file HTML ôn thi kiểu MLN122 và viết ra file bộ đề.

## Chuyển từ file .ts / .json

File ngân hàng câu hỏi viết bằng TypeScript (`questions: [{ question, options, answer, hint, rationale }]`) được đọc bằng cây cú pháp, không chạy code:

```
node scripts/ts2json.cjs mon.ts /tmp/mon.json
python3 scripts/json2deck.py /tmp/mon.json decks/MON.kaned.md '{"code":"MON","title":"Ôn thi MON"}'
```
