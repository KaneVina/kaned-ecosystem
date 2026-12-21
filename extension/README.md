# Tiện ích Kaned: Ảnh đề thành bộ đề

Tiện ích Chrome/Edge đọc ảnh đề trên FuExam và xuất file bộ đề `.md` đúng `docs/deck-format.md`. Mọi việc chạy trên máy người dùng: không gọi AI trực tuyến, không gửi ảnh đi đâu.

Trang phát tiện ích: **Công cụ → Chuyển đổi ảnh → Ảnh đề thành bộ đề** (`/app/tools/ocr?kieu=bo-de`). Trang đó mở link FuExam kèm `#kaned-md`; `from-kaned.js` thấy đuôi này thì chuyển tab sang `app.html` và đọc luôn.

| File | Việc |
|---|---|
| `ocr-worker.js` | Tìm và đọc chữ bằng PP-OCRv6 (onnxruntime-web, WASM) |
| `parse.js` | Ghép dòng chữ thành câu hỏi, phương án, đáp án, bảng, code; đọc câu hỏi chép sẵn trong bài viết |
| `bank.js` | Ghi file `.md`: gộp câu trùng, mã kỳ, mẹo, dễ nhầm, gộp vào file có sẵn |
| `app.js`, `app.html`, `app.css` | Giao diện chọn đề, soát câu, tải file |

## Đóng gói

```
python3 scripts/pack-extension.py
```

Lệnh này ghi `apps/web/public/downloads/kaned-anh-de-<phiên bản>.zip` và `apps/web/src/features/tools/deckExtension.json`. Mô hình đọc chữ và WASM (22 MB) chỉ nằm trong file zip; lệnh lấy lại chúng từ bản zip trước. `kaned-check.js` trong zip là `parseDeck` của `packages/shared/src/deck.ts`, nên **đổi luật bộ đề thì tăng `version` trong `manifest.json` rồi đóng gói lại**.
