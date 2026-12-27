# Học ngoại tuyến

## Các mảnh

| Nơi | Việc |
| --- | --- |
| `apps/web/src/pwa/sw.js` | Service worker: mở được chính ứng dụng khi không có mạng. `vite.config.ts` điền danh sách tệp rồi ghi ra `/sw.js` |
| `apps/web/src/features/offline/vault/` | Kho mã hoá: `crypto.ts` (khoá, niêm phong), `idb.ts` (IndexedDB), `vault.ts` (lưu, đọc, kiểm tra, vá) |
| `apps/web/src/features/offline/offline.ts` | Trạng thái chung: phiên ngoại tuyến, tải theo phần, đồng bộ quyền, mật khẩu kho |
| `decks.ts`, `timetable.ts`, `saved.ts` cùng thư mục | Bộ đề và tiến độ, thời khoá biểu, "hỏi máy chủ, không được thì lấy bản đã lưu" |
| `packages/shared/src/deckMerge.ts` | Trộn ba chiều tiến độ luyện đề |
| `apps/api/src/modules/documents/offline.service.ts` | Bản kê SHA-256 và từng phần của tệp, kiểm quyền ở mỗi phần |

## Service worker

- Trang luôn lấy từ mạng khi có mạng, nên `lib/updater.ts` cập nhật phiên bản như trước. Không có mạng (hoặc quá 6 giây) mới
  dùng bản đã lưu.
- `/api`, `/health`, `/version.json` không bao giờ được lưu trong bộ đệm này.
- Khi cài, mỗi tệp phải khớp SHA-256 ghi lúc build. Một tệp sai là không cài, bản cũ chạy tiếp.
- Trang nào cần chạy ngoại tuyến mà nằm trong chunk riêng thì thêm vào `LOADED_OFFLINE` trong `vite.config.ts`.

## Một tệp đi từ kho tới máy

```
Cloudinary / B2 ──► API: ghi ra tệp tạm, băm cả tệp và từng phần 4 MB
                     │  bản kê: sha256, pieces[], fingerprint
trình duyệt ◄────────┘
  mỗi phần: tải → so SHA-256 → mã hoá AES-256-GCM → ghi IndexedDB → đọc lại, giải mã, so lần nữa
  đủ mọi phần → ghi bản mô tả và bỏ bản cũ trong một transaction
```

Đứt mạng giữa chừng, hết chỗ hay sập máy đều để lại nguyên bản cũ. API chỉ đọc từ Cloudinary và kho video của Kaned, kể cả khi
bị chuyển hướng.

## Khoá

```
root (32 byte ngẫu nhiên, mỗi tài khoản một kho)
 ├─ HKDF-SHA-512 "head"         → AES-256-GCM cho bản mô tả, hồ sơ, tiến độ
 ├─ HKDF-SHA-512 "name"         → HMAC, tên bản ghi (không lộ là tài liệu nào)
 └─ HKDF-SHA-512 + 32 byte muối → AES-256-GCM cho từng tệp, mới mỗi lần lưu
```

Mỗi phần gắn kèm tài khoản, tệp, vị trí, tổng số phần và dung lượng (additional data), nên đổi chỗ, tráo giữa hai tệp, cắt bớt hay
thêm vào đều không mở được. Khoá của tệp mới mỗi lần lưu nên bộ đếm nonce không bao giờ lặp.

`root` không nằm trần trên đĩa:

- **Theo trình duyệt** (mặc định): bọc bằng một `CryptoKey` không cho xuất. Đăng xuất thì xoá khoá rồi xoá tệp.
- **Mật khẩu kho**: bọc bằng khoá từ Argon2id (64 MiB, 3 vòng). Đăng xuất chỉ khoá lại; để tab ẩn quá 15 phút cũng khoá. Quên mật
  khẩu thì chỉ còn cách xoá kho.

Phiên ngoại tuyến mở được trong 30 ngày kể từ lần cuối máy chủ xác nhận. Máy chủ từ chối phiên (đăng xuất mọi thiết bị, hết hạn) thì
phải đăng nhập lại; tài khoản bị khoá thì xoá kho.

## Tiến độ luyện đề

Máy chủ lưu cả trạng thái một lần, nên gửi thẳng bản ngoại tuyến sẽ xoá phần học trên thiết bị khác. Mỗi câu trả lời được ghi ngay
vào kho cùng với `base`, bản mà hai bên cùng biết lần cuối. Có mạng lại: lấy tiến độ trên máy chủ (`GET /decks/:id/progress`), trộn
ba chiều, gửi kết quả. Cùng một câu làm ở hai nơi thì mọi lượt đều được đếm một lần, lượt mới hơn quyết định lịch ôn. Một trạng thái
luôn đi cùng `base` của chính nó; ghép nhầm `base` mới với trạng thái cũ sẽ bị hiểu là xoá.

## Giới hạn

- Khoá "theo trình duyệt" chống sửa và chống đọc tệp rời, không chống người dùng được chính trình duyệt đó, và không chống người
  lấy được cả hồ sơ trình duyệt lẫn biết cách bóc khoá khỏi nó. Cần chống hai trường hợp này thì đặt mật khẩu kho.
- Mã độc hoặc tiện ích chạy được trong trang Kaned lúc kho đang mở thì đọc được những gì người dùng đọc được. Không cách mã hoá nào ở
  trình duyệt tránh được điều này.
- Thay cả kho bằng một bản sao cũ của chính nó không bị phát hiện khi ngoại tuyến; có mạng thì bản cũ bị so với máy chủ.
- Với bộ đề và thời khoá biểu, mã băm được tính trên máy lúc nhận (qua HTTPS), không phải từ máy chủ như tệp.
- Thời gian học ngoại tuyến không tính vào bảng xếp hạng, vì máy chủ chỉ đếm tab đang kết nối.
- Tệp đã *Xuất tệp gốc* là tệp thường, Kaned không còn bảo vệ.

## Kiểm thử

```bash
npx tsx --tsconfig apps/web/tsconfig.json --test apps/web/test/offlineVault.test.ts packages/shared/test/deckMerge.test.ts
npx tsx --test apps/api/test/offline.test.ts     # cần DATABASE_URL trong apps/api/.env
```
