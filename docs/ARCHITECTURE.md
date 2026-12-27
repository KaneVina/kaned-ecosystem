# Kiến trúc và lý do chọn

## Monorepo bằng npm workspaces

```
packages/shared  ←── apps/api
       ↑
       └───────────  apps/web
```

Không dùng Turborepo hay pnpm để không thêm công cụ phải cài. `packages/shared` được cả hai app import,
nên một DTO đổi tên là lỗi biên dịch ở cả hai phía ngay lập tức, thay vì lỗi runtime lúc chạy thật.

Web dùng alias trỏ thẳng vào **source** của shared (`vite.config.ts` và `tsconfig.json`), nên sửa shared là
hot reload thấy ngay. API import qua `dist`, vì vậy script `predev`/`prebuild` của API tự build shared trước.

## Vì sao Drizzle thay vì Prisma

Prisma tải engine binary riêng cho từng nền tảng khi `generate`. Trên Windows và trên Render đó là một
bước dễ vỡ (và trong môi trường bị chặn mạng thì không tải được). Drizzle là TypeScript thuần: không
binary, không bước generate, `npm install` là xong. Schema trong `apps/api/src/db/schema.ts` vừa là định
nghĩa bảng vừa là kiểu dữ liệu, và `db.query.*` cho API quan hệ gần giống Prisma.

## Dữ liệu

```
University ─┬─ Faculty → Major (termCount, passMark) → (majorSubjects: termNo, requirements) → Subject
            ├─ AcademicTerm (Fall 2026, HK1 2026–2027…)
            └─ Subject ─┬─ subjectPrerequisites  (chỉ mục phẳng dựng lại từ requirements)
                        ├─ subjectFolders (cây thư mục: parentId, tối đa 3 cấp)
                        ├─ documents (tệp hoặc liên kết, gắn AcademicTerm, nằm trong một thư mục hoặc không)
                        │    → reviews / bookmarks / tags
                        └─ grades (của từng user)

userIdentities  tài khoản Google / Microsoft / GitHub / Facebook gắn với user (mỗi nhà cung cấp tối đa một)
activitySessions mỗi lần vào app của một tab: bắt đầu, lần báo cuối, thời gian dùng, thiết bị, IP
pageViews       từng trang / tài liệu / môn đã mở trong một phiên, xem bao nhiêu giây
userEvents      đăng nhập, tìm kiếm, tải, đăng, lưu, đánh giá… (users.lastSeenAt = lần báo cuối)
adminActivity   nhật ký thao tác quản trị
idempotencyKeys sổ ghi Idempotency-Key và kết quả đã trả
appMeta         phiên bản dữ liệu mẫu đã nạp
```

Mỗi trường tự đặt tên kỳ học (`academic_terms`), nhưng mỗi kỳ ánh xạ về cặp chuẩn (niên khoá, học kỳ 1 / 2 /
hè) mà thư viện lọc chung, nên trường mới không làm vỡ bộ lọc. Tài liệu dạng liên kết dùng định dạng `LINK`:
`file_url` là địa chỉ, không có `file_public_id` và dung lượng là 0.

Thư mục (`subject_folders`) thuộc về đúng một môn, tên không trùng trong cùng một thư mục cha, và xoá thư mục
cha thì thư mục con xoá theo (`ON DELETE CASCADE`). API không để chuyện đó xảy ra với dữ liệu thật: trước
khi xoá, nó đưa tài liệu và thư mục con lên thư mục cha. `documents.folder_id` là `ON DELETE SET NULL` để
không bao giờ mất tài liệu. API kiểm tra vòng lặp và độ sâu mỗi khi đổi thư mục cha.

`majorSubjects` là chương trình học: nó giữ `termNo`, tức môn đó thuộc kỳ mấy của ngành nào — cùng một môn
có thể nằm ở kỳ 3 của ngành này và kỳ 5 của ngành khác. `subjectPrerequisites` là đồ thị có hướng, mỗi cạnh
mang một loại:

| Loại | Nghĩa |
| --- | --- |
| `PREREQUISITE` | Phải qua môn kia trước |
| `COREQUISITE` | Học cùng kỳ cũng được |
| `PRIOR` | Phải đã học, điểm thế nào không quan trọng |

Thêm một module mới chỉ là thêm bảng trỏ vào `users` và `subjects`; phần còn lại không phải sửa.

## Idempotency-Key

`middleware/idempotency.ts` theo bản nháp IETF *Idempotency-Key* và cách Stripe làm. Khoá thuộc về một
người gọi (user, hoặc IP nếu chưa đăng nhập) và sống 24 giờ:

1. Yêu cầu đầu tiên giữ chỗ cho khoá bằng `INSERT … ON CONFLICT DO NOTHING` — hai yêu cầu đồng thời thì
   chỉ một cái chạy, cái kia nhận 409 kèm `Retry-After`.
2. Phản hồi 2xx được ghi vào sổ **trước khi** gửi về, nên lần thử lại ngay sau đó thấy kết quả.
3. Cùng khoá, cùng nội dung (băm SHA-256 của method + path + body) → phát lại phản hồi đã lưu.
   Cùng khoá, nội dung khác → 422.
4. Phản hồi 4xx / 5xx giải phóng khoá, để người dùng sửa lỗi rồi gửi lại bằng chính khoá đó.
5. Khoá kẹt ở trạng thái "đang xử lý" quá 60 giây (server chết giữa chừng) được nhường cho lần thử sau.

Phía web, interceptor của axios gắn khoá cho mọi POST / PUT / PATCH / DELETE; các biểu mẫu dùng
`useIdempotencyKey`, giữ một khoá cho tới khi lưu thành công và đổi khoá khi nội dung đổi.

## Đường đi của một request

```
request
  → helmet, cors (credentials), compression, cookieParser
  → rate limit cho /api
  → router của module
      → validate(zod schema từ shared)  →  res.locals
      → service (truy vấn Drizzle)
      → dto mapper (row → DTO mà shared khai báo)
  → errorHandler (ApiError | ZodError | mã lỗi Postgres 23505 / 23503)
```

Service không bao giờ trả thẳng row của database ra ngoài: mọi phản hồi đi qua một mapper trong
`src/lib/dto.ts`, nên không có chuyện lộ `passwordHash` vì quên `select`.

## Phiên đăng nhập

| | Access token | Refresh token |
| --- | --- | --- |
| Sống | 15 phút | 30 ngày |
| Ở đâu | Biến trong bộ nhớ tab | Cookie `httpOnly`, path `/api/auth` |
| Lưu ở server | Không | Có, đã băm HMAC |
| Khi dùng | Gắn vào header mỗi request | Đổi lấy cặp token mới, và bị xoay vòng |

Access token không nằm trong `localStorage`, nên một script chèn được vào trang cũng không đọc được nó.
Refresh token xoay vòng mỗi lần dùng: nếu một token cũ bị dùng lại, nó đã bị thu hồi.

### Theo dõi hoạt động

`lib/activity.ts` (web) mở một page view mỗi khi đường dẫn đổi (`POST /api/activity/views`, trả về một
token mã hoá) và báo về mỗi 30 giây bằng `navigator.sendBeacon` (`POST /api/activity/ping`). Beacon không
gửi được header, nên nó mang token thay cho access token; token chỉ ghi được vào đúng page view đó. Server
cộng số giây nhưng không quá thời gian thật kể từ lần báo trước. Sự kiện (đăng nhập, tìm kiếm, tải…) được
ghi ở phía server bằng `trackEvent()` ngay trong route tương ứng, không bao giờ làm hỏng request. Lịch sử
cũ hơn `ACTIVITY_RETENTION_DAYS` bị xoá sau mỗi 6 giờ.

### Đăng nhập bằng tài khoản bên thứ ba

`modules/auth/oauth/providers.ts` mô tả từng nhà cung cấp (URL, scope, cách đọc hồ sơ); thêm một hãng là
thêm một mục ở đó và hai biến môi trường. `oauth.service.ts` chạy luồng authorization code ở phía server:

```
GET /api/auth/oauth/:provider/start     → cookie kaned_oauth (state, PKCE, nonce; AES-GCM, 10 phút) → nhà cung cấp
GET /api/auth/oauth/:provider/callback  → so state, đổi code lấy token, đọc hồ sơ, tìm / liên kết / tạo user,
                                          đặt refresh cookie như đăng nhập thường → WEB_URL/auth/callback
```

Không có access token nào được trả trong URL: phía web chỉ cần chạy `bootstrapSession()` như khi tải lại
trang. Google và Microsoft là OpenID Connect nên ID token còn bị kiểm `aud` và `nonce`. Liên kết thêm một
nhà cung cấp cho tài khoản đang đăng nhập dùng vé một lần (`POST /auth/oauth/:provider/link`, mã hoá, sống 2
phút) thay cho cookie phiên, để một trang lạ không tự kích hoạt được việc liên kết.

Trên web, axios interceptor bắt lỗi 401, gọi `/auth/refresh` **một lần duy nhất** dù mười request cùng
hỏng một lúc (single-flight), rồi chạy lại các request đã hỏng. Lúc mở trang, `bootstrapSession()` thử
refresh trước khi router quyết định điều hướng, nên tải lại trang không bị đẩy về trang đăng nhập.

## Front end

- **TanStack Query** giữ toàn bộ dữ liệu server; không có global store nào khác. Khoá query tập trung
  trong `lib/queryClient.ts` để không bao giờ gõ sai chuỗi khoá.
- **Bộ lọc nằm trong URL** (`useLibraryFilters`), nên một trang thư viện đã lọc có thể lưu lại, chia sẻ,
  và nút back của trình duyệt hoạt động đúng.
- **CSS thuần, không framework**: `styles/kaned.css` là hệ thiết kế của bản prototype (biến màu, chữ,
  bóng, bán kính, mọi component), `styles/app.css` thêm phần riêng của app (công cụ, Môn học & điều
  kiện, GPA, đăng nhập). Đổi chủ đề là sửa biến ở đầu `kaned.css`.
- **Primitive trước, trang sau**: `components/ui/` là Button, Field, Badge, Panel, Dropdown, Modal,
  Skeleton, Toast… sinh ra đúng class của hệ thiết kế. Mọi trang chỉ ghép primitive lại, nhờ vậy
  khoảng cách, bán kính và trạng thái focus giống nhau ở mọi nơi mà không cần ai nhớ con số.
- **Trang giấy vẽ bằng code**: `components/paper/` dựng trang xem trước (đề thi, slide, ghi chép, bảng
  tính…) từ thông tin tài liệu khi chưa có ảnh thumbnail, nên thư viện không bao giờ có ô trống.
- **Môn học & điều kiện là một trang**: danh sách 9 kỳ có ô nhập điểm ngay trên từng dòng, bảng chi
  tiết bên phải. Mỗi lần gõ, `evaluatePlan` chạy lại ở trình duyệt nên trạng thái học được / bị chặn
  đổi tức thì; chỉ khi bấm “Lưu điểm” mới gọi API. Trang GPA dùng chung bản nháp điểm đó.
- **Lưu dấu tài liệu cập nhật lạc quan**: bấm là đổi ngay trên cache, lỗi thì trả lại trạng thái cũ.

## Ngoại tuyến

Xem [`OFFLINE.md`](OFFLINE.md): service worker, kho mã hoá, tệp theo từng phần và cách trộn tiến độ luyện đề.

## Tải file

```
browser ──POST /api/uploads/signature──► API  (ký bằng api_secret, không trả secret ra)
browser ──POST upload (XHR, có %)─────► Cloudinary
browser ──POST /api/documents─────────► API  (lưu url + public_id + bytes)
```

Tệp không đi qua Node, nên một file 50 MB không chiếm RAM của server. Khi Cloudinary chưa cấu hình,
API trả `mode: "local"` và nhận tệp qua multer — front end không cần biết sự khác biệt.

## Chuẩn bị cho Render + Vercel

- `app.set('trust proxy', 1)` để rate limit và cookie `Secure` nhìn đúng IP phía sau proxy.
- CORS đọc danh sách origin từ biến môi trường, không hard-code.
- Cookie đổi sang `SameSite=None; Secure` khi production, vì web và API khác domain.
- Pool database giữ trong `globalThis` để tsx reload lúc dev không làm cạn connection.
- `VITE_API_URL` rỗng khi dev (Vite proxy `/api`), trỏ Render khi production.

## Trang quản trị

`/api/admin/*` nằm sau `requireAuth` + `requireRole('ADMIN', 'MODERATOR')` + Idempotency-Key cho mọi lệnh
ghi; các route học vụ và người dùng thêm `requireRole('ADMIN')`. Mỗi thao tác ghi một dòng vào
`admin_activity`. Phía web, khu quản trị là một chunk riêng (`React.lazy`) nên sinh viên không phải tải nó.

Giao diện quản trị có bộ token riêng (`--a-*` trong `admin.css`): nền xám trung tính, màu tím chỉ dành cho
nút chính, mục đang chọn và viền focus. Các mảnh dùng chung nằm trong `features/admin/ui.tsx`: `AdminHead`,
`StatCard`, `ActionMenu` (menu "⋯" render qua portal để không bị bảng cắt), `Dialog` / `ConfirmDialog`
(xoá thứ quan trọng phải gõ lại tên), `Sheet` (form trượt từ phải), `Pager`, `TableSkeleton`, `EmptyBlock`.
`CommandPalette.tsx` là bảng tìm nhanh Ctrl K.

Sửa điều kiện trong chương trình xong, API dựng lại `subject_prerequisites` cho các môn liên quan từ các
luật `subject` ở cấp trên cùng của mọi chương trình chứa môn đó (lấy mức chặt hơn nếu hai chương trình
khác nhau). Đổi mã môn thì mọi luật trong cùng trường nhắc tới mã cũ được viết lại sang mã mới.

## Thêm một module mới

Ví dụ thẻ ghi nhớ:

1. `packages/shared` — thêm schema zod, DTO, và logic ôn tập thuần (cùng chỗ với GPA và planner).
2. `apps/api/src/db/schema.ts` — thêm bảng `flashcards` trỏ vào `users`, `subjects`.
3. `apps/api/src/modules/flashcards/` — routes + service, rồi mount trong `routes.ts`.
4. `apps/web/src/features/flashcards/` — hook query + trang.
5. `components/layout/AppShell.tsx` — thêm một dòng vào mảng `TOOLS`; menu Công cụ tự có mục mới.

Không phải sửa phần nào của thư viện, GPA hay kế hoạch học tập.
