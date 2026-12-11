# Tiến độ

Cập nhật: 2026-11-12

| Giai đoạn | Trạng thái |
| --- | --- |
| 0. Khung monorepo, DB, layout | Xong |
| 1. Hồ sơ và kỹ năng | Xong |
| 2. Vòng lặp xác thực | Xong |
| 3. Xã hội và an toàn | Xong |
| 4. Cộng đồng góp ý | Xong |
| 5. Sẵn sàng triển khai demo | Xong |

## Bước 0 — xong
- pnpm workspaces + Turborepo; `apps/web`, `packages/{db,domain,validation,api}`.
- docker-compose: Postgres (5433) + MinIO (9000/9001), bucket tạo tự động.
- `packages/db`: Prisma 7 schema (43 bảng, map đúng tên SQL), 3 migration, seed demo (19 kỹ năng, 11 người dùng).
- Khung tRPC (`publicProcedure`/`protectedProcedure`/`editorProcedure`, map DomainError), JobRunner, đọc app_config.
- `apps/web`: Next.js 16 App Router, Tailwind 4 token, font Be Vietnam Pro (subset vietnamese), PWA manifest, thanh điều hướng dưới 5 mục.
- lint + typecheck + test xanh; `next build` chạy được.

## Giai đoạn 1 — xong
- domain: cây kỹ năng, chi tiết kỹ năng, khám phá (tìm kiếm, hiếm nhất, thịnh hành, gần bạn), hồ sơ, onboarding, độ hiếm, cấp tài khoản; làm trước lõi submitProof/assignReviewers/finalizeProof. 48 test.
- api: Auth.js (Google, magic link, đăng nhập dev), cookie + Bearer, proxy chuyển hướng, router giai đoạn 1. 18 test.
- ui: bộ thành phần (huy hiệu vải thêu, sheet ⓘ...), Đăng nhập, Onboarding, Hồ sơ, Cây kỹ năng, Chi tiết kỹ năng, Khám phá; chụp và soi 360/390px.
- qa: Playwright 32 e2e xanh 2 lần liên tiếp; rà soát quy tắc bắt buộc đạt (docs/QA.md).
- Cổng: lint + typecheck + test + e2e + next build xanh.

## Giai đoạn 2 — xong
- domain: submitProof (giới hạn media, trùng hash → disputed), assignReviewers (điều kiện + loại trừ), submitReview, finalizeProof (1 transaction, idempotent, an toàn khi 3 phiếu đồng thời), kháng nghị, gán lại khi quá hạn, hồi uy tín tuần. 
- api: upload presigned PUT lên MinIO/R2 + SHA-256 server, URL xem có hạn theo quyền, router proof/review/levelUp/share, POST /api/cron + GitHub Actions mỗi 10 phút, ảnh OG thẻ chia sẻ, header bảo mật.
- ui: Đăng bằng chứng (quay MediaRecorder 720p hoặc chọn file), Trạng thái bằng chứng + kháng nghị, Duyệt ẩn danh theo tiêu chí + báo cáo, Lên cấp (huy hiệu "khâu"), trang chia sẻ công khai.
- qa: e2e nộp → 3 người duyệt → lên cấp; trượt + kháng nghị; chặn người không được phân công; cron secret.
- Cổng: lint + typecheck + 129 unit test + 46 e2e + next build xanh.

## Giai đoạn 3 — xong
- Trang chủ (nhiệm vụ ngày, chuỗi ngày, feed, cheer), Thử thách (thử thách tuần, đấu 1v1, chờ duyệt ẩn danh), Hồ sơ người khác + theo dõi + nhắn tin + trao đổi kỹ năng (/swaps), Thông báo, Quản trị biên tập viên (báo cáo, xử phạt, thu hồi level, trùng hash, kháng nghị).
- e2e: thu hồi level (level hạ, XP âm, −15 uy tín người duyệt, không xóa bản ghi), quyền admin, nhắn tin, đấu 1v1. 61/61 xanh 2 lần (chế độ E2E_PROD=1).

## Giai đoạn 4–5 — xong
- domain: đề xuất kỹ năng mới, sửa tiêu chí có trọng số, closeExpiredProposals, người duyệt dự phòng (D68), recomputeUserCaches. 93 test.
- api: router proposal.*, admin.proposals; header bảo mật, vercel.json. 41 test.
- ui: form đề xuất, danh sách/chi tiết đề xuất, bỏ phiếu trên Chi tiết kỹ năng, quản trị đề xuất; PWA (icon, service worker offline), giao diện sáng "giấy sổ tay", trạng thái rỗng/lỗi/đang tải.
- lead: DEPLOY.md, `pnpm db:deploy:remote`, build production cục bộ chạy được.

## Kiểm tra cuối (2026-11-12)
- `pnpm check`: lint + typecheck xanh; 152 unit test (domain 93, api 41, validation 18).
- `E2E_PROD=1 pnpm e2e`: 72/72 Playwright (giai đoạn 1–5), xanh nhiều lần liên tiếp.
- `pnpm build` + `next start` cục bộ: chạy được; cron không secret → 401, đăng nhập dev tắt ở production, có CSP.

## Lỗi còn tồn tại
- Trang "không tìm thấy" trả HTTP 200 thay vì 404 ở các segment có `loading.tsx` (do streaming); nội dung vẫn chặn đúng và có `noindex`. Sửa sau: kiểm tồn tại/quyền ở `layout.tsx`.
- Chưa chạy thử thật trên Vercel + Neon + R2 (cần tài khoản) — làm theo docs/DEPLOY.md.
- Hash video là SHA-256 (D20); perceptual hash để bản chính thức.
- DB dev `skillverse` còn dữ liệu thử của các agent; `SEED_RESET=1 pnpm db:seed` để làm sạch.
- Ổ đĩa máy dev còn ~5 GB.

## Bản cập nhật tăng trưởng v2 (2026-12-10) — xong

Theo lộ trình trong `reports/Kế hoạch tăng trưởng SkillVerse.md`. Quyết định: D72–D118.

- **Mốc thay cho cấp:** mỗi kỹ năng 5 mốc có tên, việc cần làm và mô tả (`skill_levels.title/description`). Tự đánh dấu mốc (không XP) hoặc nhờ cộng đồng xác nhận bằng video (XP + huy hiệu thêu). Lưu bài/kỹ năng/video; video tối đa 60 giây, 480p, 20MB.
- **Giai đoạn 0–1 (đo lường, vào app dễ):** sự kiện nội bộ + tab "Số liệu" cho admin; cron mỗi giờ; duyệt 2 người đồng ý hoặc 1 người tin cậy, quá 7 ngày thì hết hạn; nhóm tuổi (dưới 16 không đăng công khai); khách xem tự do, tick mốc đầu trên máy rồi mới mời đăng nhập; mã 6 số qua email, Google One Tap; dải "Mở bằng trình duyệt" trong Zalo/Facebook/TikTok; sitemap, robots.
- **Giai đoạn 2 (nội dung và cộng đồng):** mẹo nhanh (chữ, các bước, 1 ảnh hoặc clip) có trang công khai; bộ sưu tập đã lưu theo kỹ năng; "Đang học kỹ năng này"; nhãn Thành viên sáng lập; duyệt kiểu cổ vũ + mẹo bắt buộc khi chưa đạt; quy tắc tại chỗ đăng.
- **Giai đoạn 3 (vòng quay lại):** tùy chọn thông báo, email gộp theo hoạt động, bản tin tuần, hủy nhận có bước xác nhận; web push (VAPID); nhịp tuần có tuần nghỉ, không có trạng thái "mất chuỗi"; ghi nhận luyện tập; tổng kết tháng có thẻ chia sẻ. Thanh dưới: Trang chủ / Khám phá / + / Thông báo / Hồ sơ.
- **Giai đoạn 4 (sau cờ tính năng):** tổ đội 2–5 người (`groups`), xác thực số điện thoại (`phone_verification`), đăng nhập Zalo/Facebook (bật khi có khóa trong env). Admin có tab "Tính năng".
- **Giao diện:** theme "nhãn mật ong trên giấy sổ tay" (`docs/THEME-REVIEW.md`); phông Grenze (tiêu đề), Alegreya SC (nhãn danh hiệu), Mansalva (viết tay), Be Vietnam Pro (thân bài); lớp game: thú đồng hành 6 loài, áo khoác huy hiệu, bản đồ đường mòn thay cây kỹ năng, thẻ nhân vật. Hình là SVG; cách thay bằng ảnh họa sĩ/AI ghi trong `apps/web/components/game/companion/README.md`.

### Kiểm tra cuối (2026-12-10)
- `pnpm lint && pnpm typecheck && pnpm test`: xanh; 422 unit test (domain 258, api 115, validation 49).
- `E2E_PROD=1 pnpm e2e`: 136/136 trên bản build production, chạy lại sau lượt vá chỗ hở (2026-12-11) vẫn 136/136.
- Lượt vá (2026-12-11): 10 chỗ hở backend (bình luận mẹo đọc công khai, `hasEmail`, đếm chưa đọc, `recap.available`…); 404 thật cho trang công khai (D120); bảng trượt co theo nội dung; tự bật lại push sau đăng nhập; bớt chữ trang kỹ năng. Unit test: 433.
- Migration 0001–0019; `SEED_RESET=1 pnpm db:seed` chạy lặp được. DB dev đã seed lại sạch (`groups` bật, `phone_verification` tắt).

### Còn tồn tại / chưa kiểm chứng
- Đăng nhập Zalo chưa chạy với máy chủ Zalo thật (chỉ test với bản giả lập); Facebook, Google One Tap chưa chạy thật vì chưa có khóa. Giả định ghi trong `docs/DEPLOY.md`.
- Tài khoản Zalo/Facebook không có email; chưa có gộp tài khoản, chưa có đổi số điện thoại.
- Chưa nối nhà cung cấp SMS thật (local in mã ra console). Email thật (SMTP) và web push thật chưa chạy trọn vòng.
- Chưa thử trên điện thoại thật: làm theo `docs/DEVICE-TEST.md`.
- Pháp lý: Nghị định 147/2024 (xác thực số điện thoại, giấy phép khi đông người dùng) cần luật sư xác nhận.
- `docs/THEME-REVIEW.md` còn ghi line-height cũ của hero/display (1.15/1.17); giá trị thật là 1.2/1.22.
- Bộ lọc "nét mực" của thú đồng hành chưa đo hiệu năng trên máy yếu.
- Ảnh OG của mẹo chưa có hình. Thông báo đẩy tự bật lại sau đăng nhập chưa thử trên trình duyệt thật.
- Một số spec e2e có thể để lại trạng thái trong DB dùng chung; mới sửa chỗ gây lỗi (`post_ban`). e2e tự gọi `caffeinate` trên macOS để máy không ngủ giữa lượt chạy.
- Các mục tồn tại từ MVP (SHA-256 thay perceptual hash, chưa triển khai thật Vercel/Neon/R2) vẫn còn. Lỗi 404 trả 200 đã sửa (D120).
