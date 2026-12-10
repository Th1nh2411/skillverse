# Triển khai demo miễn phí

Cấu hình: **Vercel Hobby** (web), **Neon** (Postgres), **Cloudflare R2** (video), **GitHub Actions** (cron mỗi giờ). Tổng chi phí: 0 đồng trong hạn mức miễn phí.

Thứ tự nên làm: 1 → 2 → 3 → 4 → 5 → 6 → 7. Mỗi bước ghi lại giá trị cần dùng ở bước sau.

---

## 1. Đẩy code lên GitHub

1. Tạo repository **private** trên GitHub (vd. `skillverse`).
2. Tại thư mục dự án:
   ```bash
   git remote add origin git@github.com:<tài-khoản>/skillverse.git
   git push -u origin main
   ```

## 2. Neon — database Postgres

1. Đăng ký tại https://neon.tech (đăng nhập bằng GitHub được).
2. **Create project**: tên `skillverse`, Postgres 16, **region gần Vercel** (vd. *AWS Asia Pacific (Singapore)* nếu dùng Vercel `sin1`).
3. Vào **Connection Details** (nút *Connect*), chọn database `neondb`, lấy hai chuỗi:
   - **Pooled connection** (host có `-pooler`) → dùng làm `DATABASE_URL`.
   - **Direct connection** (tắt "Connection pooling") → dùng làm `DIRECT_URL`.
   Cả hai phải có `?sslmode=require`.
4. Chạy migration + seed dữ liệu demo từ máy của bạn:
   ```bash
   DIRECT_URL="postgresql://...neon.tech/neondb?sslmode=require" \
   DATABASE_URL="postgresql://...-pooler...neon.tech/neondb?sslmode=require" \
   pnpm db:deploy:remote
   ```
   Script (`scripts/deploy-db.sh`) chạy `prisma migrate deploy` rồi seed. Seed tự bỏ qua nếu đã có dữ liệu, nên chạy lại an toàn. Các lần cập nhật schema sau chỉ cần chạy lại lệnh này.

## 3. Cloudflare R2 — lưu video

1. Đăng ký Cloudflare, vào **R2 Object Storage** (cần thêm phương thức thanh toán để mở R2, nhưng gói miễn phí 10 GB không tính tiền).
2. **Create bucket**: tên `skillverse-proofs`, location *Automatic*. **Không** bật Public access (bucket private, video chỉ xem qua URL ký có thời hạn).
3. Ghi lại **Account ID** (trang tổng quan R2). Endpoint S3: `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.
4. **Manage R2 API Tokens → Create API token**: quyền *Object Read & Write*, giới hạn vào bucket `skillverse-proofs`. Ghi lại **Access Key ID** và **Secret Access Key** (chỉ hiện một lần).
5. Bucket → **Settings → CORS Policy → Edit**, dán (thay `<domain>` ở bước 4; thêm URL preview nếu cần):
   ```json
   [
     {
       "AllowedOrigins": ["https://<domain>"],
       "AllowedMethods": ["PUT", "GET", "HEAD"],
       "AllowedHeaders": ["content-type"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
   Thiếu bước này, trình duyệt sẽ báo lỗi CORS khi tải video lên.

## 4. Vercel — web app

1. Đăng nhập https://vercel.com bằng GitHub → **Add New → Project** → chọn repository `skillverse`.
2. **Root Directory**: `apps/web`. Framework: Next.js (tự nhận). Giữ bật "Include files outside the root directory".
   Lệnh cài và build đã nằm trong `apps/web/vercel.json` (cài ở gốc monorepo, build qua Turborepo để chạy `prisma generate`), không cần sửa ở giao diện.
3. `apps/web/vercel.json` đặt region `sin1`. Nếu Neon ở vùng khác, đổi region cho cùng vùng.
4. **Environment Variables** (áp dụng cho Production và Preview). Đặt **trước** lần build đầu tiên, vì CSP đọc địa chỉ kho video lúc build:

   | Biến | Giá trị |
   | --- | --- |
   | `DATABASE_URL` | Chuỗi Neon **pooled** |
   | `DIRECT_URL` | Chuỗi Neon **direct** |
   | `DATABASE_POOL_MAX` | `5` |
   | `AUTH_SECRET` | Kết quả `openssl rand -base64 32` |
   | `AUTH_URL` | `https://<domain>` (Production; Preview để trống) |
   | `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Tùy chọn, xem mục Đăng nhập |
   | `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Tùy chọn (Google One Tap): **cùng giá trị** với `AUTH_GOOGLE_ID` |
   | `EMAIL_SERVER` | SMTP cho magic link, vd. `smtps://resend:<API_KEY>@smtp.resend.com:465` |
   | `EMAIL_FROM` | vd. `SkillVerse <no-reply@<domain-đã-xác-minh>>` |
   | `S3_ENDPOINT` | `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` |
   | `S3_PUBLIC_ENDPOINT` | Giống `S3_ENDPOINT` |
   | `S3_REGION` | `auto` |
   | `S3_BUCKET` | `skillverse-proofs` |
   | `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Token R2 ở bước 3 |
   | `CRON_SECRET` | Chuỗi ngẫu nhiên dài (`openssl rand -hex 32`) |
   | `NEXT_PUBLIC_APP_URL` | `https://<domain>` (cũng là gốc của mọi link trong email gọi lại) |
   | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Tùy chọn (web push), xem mục Email gọi lại và thông báo đẩy |

   **Không** đặt `AUTH_DEV_LOGIN` ở Production. (Dù đặt nhầm, code vẫn tắt đăng nhập dev khi `VERCEL_ENV=production`.)
   Nếu muốn cho người xem demo đăng nhập nhanh bằng tài khoản seed trên **Preview**, đặt `AUTH_DEV_LOGIN=true` và `AUTH_DEV_LOGIN_ALLOW_PRODUCTION=true` chỉ cho môi trường Preview.
5. **Deploy**. Domain mặc định dạng `skillverse-<xxx>.vercel.app` — đây là `<domain>`. Sau khi có domain: cập nhật `AUTH_URL`, `NEXT_PUBLIC_APP_URL`, CORS R2 (bước 3.5) cho đúng, rồi **Redeploy**.

### Đăng nhập
- **Email (magic link + mã 6 số)**: mỗi email đăng nhập chứa cả link và mã 6 số (hiệu lực 10 phút, tối đa 5 lần nhập sai — `app_config.email_code`); người mở email ở thiết bị/trình duyệt khác gõ mã ở màn đăng nhập (`POST /api/auth/email-code`). Số email gửi và số lần thử mã bị giới hạn theo email + IP (`app_config.rate_limits`). Cần `EMAIL_SERVER` + `EMAIL_FROM`. Cách miễn phí: Resend (3.000 email/tháng), xác minh một domain riêng hoặc dùng địa chỉ thử nghiệm của Resend. Nếu để trống, link đăng nhập chỉ in ra **Vercel → Logs** (dùng tạm được khi tự thử).
- **Google** (tùy chọn): Google Cloud Console → APIs & Services → Credentials → *OAuth client ID* (Web application). Authorized redirect URI: `https://<domain>/api/auth/callback/google`. Màn đồng ý OAuth để chế độ *Testing* và thêm email người thử. Nút Google chỉ hiện khi đặt đủ hai biến.
- **Google One Tap** (tùy chọn, dùng chung OAuth client ở trên): đặt thêm `NEXT_PUBLIC_GOOGLE_CLIENT_ID` = `AUTH_GOOGLE_ID` rồi **Redeploy** (biến `NEXT_PUBLIC_*` và CSP được chốt lúc build). Trong OAuth client, thêm **Authorized JavaScript origins**: `https://<domain>` (local: `http://localhost:3000` và `http://localhost`). Server xác minh ID token ở `POST /api/auth/one-tap` (chữ ký JWKS của Google, audience = `AUTH_GOOGLE_ID`, issuer, hạn). Khi có biến Google, CSP tự cho phép `https://accounts.google.com/gsi/` và COOP đổi thành `same-origin-allow-popups`. Email đã có tài khoản đăng ký bằng magic link sẽ KHÔNG tự liên kết với Google (trả `ACCOUNT_NOT_LINKED`, giống Google OAuth).

### Email gọi lại và thông báo đẩy (Giai đoạn 3)

**Email (kênh chính).** Dùng lại đúng `EMAIL_SERVER` + `EMAIL_FROM` của email đăng nhập — không thêm biến nào. Với Resend:

1. https://resend.com → **Domains → Add Domain**, thêm các bản ghi DNS (SPF, DKIM) rồi chờ *Verified*. Nên thêm cả bản ghi DMARC (`_dmarc` TXT `v=DMARC1; p=none`), vì Gmail / Yahoo đòi SPF + DKIM + DMARC và hủy nhận một chạm cho thư gửi hàng loạt.
2. **API Keys → Create** (quyền *Sending access*) → `EMAIL_SERVER=smtps://resend:<API_KEY>@smtp.resend.com:465`, `EMAIL_FROM="SkillVerse <no-reply@<domain-đã-xác-minh>>"`.
3. Gói miễn phí của Resend: 100 email/ngày, 3.000 email/tháng — tính CHUNG với email đăng nhập. `app_config.email_rules.daily_cap` (mặc định 90) chặn email gọi lại ở dưới mức đó; email đến lượt sau sẽ đi ở lượt cron kế tiếp. Lên gói trả phí thì nâng `daily_cap` và `send_batch` (mặc định 30 email mỗi lượt cron) bằng một câu `UPDATE app_config`.
4. Không cần cấu hình gì cho hủy nhận: mỗi email có header `List-Unsubscribe` + `List-Unsubscribe-Post` (RFC 8058) trỏ về `https://<domain>/api/email/unsubscribe?t=<token>` — token ký bằng khóa dẫn xuất từ `AUTH_SECRET`. **Đổi `AUTH_SECRET` làm mọi link hủy nhận trong email cũ hết hiệu lực** (người dùng vẫn tắt được trong cài đặt thông báo).
5. Cron mỗi giờ (mục 5) làm cả ba việc: gom thông báo chưa đọc thành MỘT email mỗi người (tối đa một email mỗi 24 giờ), tạo bản tin tuần vào tối Chủ nhật 19:00–23:00 giờ Việt Nam, rồi gửi. Không có biến riêng để bật / tắt: tắt bản tin bằng `email_rules.digest.enabled = false`, tắt email hoạt động bằng `email_rules.activity_kinds = []`.
6. Địa chỉ seed `*@demo.skillverse.local` không bao giờ nhận email (`email_rules.skip_domains`).

**Web push (Android, máy tính, và iPhone ĐÃ cài ứng dụng lên màn hình chính).** Tùy chọn — thiếu một trong ba biến thì tính năng tự tắt (`push.publicKey` trả `enabled: false`, giao diện ẩn lời mời).

1. Tạo cặp khóa VAPID một lần cho mỗi môi trường (Production và Preview nên dùng hai cặp khác nhau):
   ```bash
   npx web-push generate-vapid-keys
   # hoặc trong repo: pnpm --filter @skillverse/api exec web-push generate-vapid-keys
   ```
2. Trên Vercel đặt `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (đánh dấu *Sensitive*) và `VAPID_SUBJECT` = `mailto:<email-người-vận-hành>` hoặc `https://<domain>` (bắt buộc đúng một trong hai dạng), rồi **Redeploy**. Không commit khóa; không đổi khóa sau khi đã có người đăng ký (đổi khóa = mọi thiết bị phải bật lại thông báo).
3. Không cần sửa CSP: trình duyệt tự nói chuyện với máy chủ push của hãng; server gửi từ Node runtime (`/api/trpc` và `/api/cron` đã đặt `runtime = "nodejs"`).
4. Thông báo được gửi ngay sau response của thao tác tạo ra nó (Next `after()`), cron mỗi giờ gửi bù. Giờ yên lặng mặc định 22:00–07:00 giờ Việt Nam, tối đa 6 lần đẩy mỗi người mỗi ngày — chỉnh ở `app_config.push_rules`.
5. iPhone / iPad chỉ nhận web push khi người dùng đã "Thêm vào Màn hình chính" (iOS 16.4+). Vì vậy email vẫn là kênh chính.

## 5. GitHub Actions — cron mỗi giờ

Workflow `.github/workflows/cron.yml` gọi `POST /api/cron` **mỗi giờ ở phút 17** (hết hạn bằng chứng chờ quá 7 ngày, gán lại / bù người duyệt, đóng đề xuất hết hạn, hồi uy tín hằng tuần, đóng đấu 1v1, dọn dữ liệu tạm, và cuối lượt: gom + gửi email gọi lại, gửi bù web push).

Vì sao không chạy 10 phút/lần: Neon gói miễn phí có 100 CU-giờ/tháng và tự ngủ sau 5 phút không có truy vấn; cron dày giữ database thức suốt ngày và đốt hết hạn mức. Mọi hạn (48 giờ duyệt, 7 ngày hết hạn bằng chứng, hạn bỏ phiếu...) đều so theo thời gian nên chạy thưa chỉ làm việc trễ tối đa khoảng một giờ. Mỗi lần gọi, handler chạy đúng một truy vấn rẻ "có gì đến hạn không?"; không có việc thì trả ngay `{"ok":true,"idle":true}`. Đừng tăng tần suất nếu chưa nâng gói Neon.

1. Repository → **Settings → Secrets and variables → Actions**:
   - Tab *Secrets*: `CRON_SECRET` = **cùng giá trị** với Vercel.
   - Tab *Variables*: `APP_URL` = `https://<domain>`.
2. Tab **Actions** → *cron* → **Run workflow** để chạy thử ngay.

Lưu ý: GitHub có thể trễ lịch vài phút, và tự tắt lịch ở repo không có hoạt động trong 60 ngày (bật lại ở tab Actions).

## 6. Checklist sau triển khai

Thay `<domain>` và `$CRON_SECRET`:

- [ ] `https://<domain>/login` mở được, chữ tiếng Việt và font hiển thị đúng.
- [ ] `curl -sI https://<domain>/login | grep -i content-security-policy` có kết quả.
- [ ] `curl -s -o /dev/null -w "%{http_code}" -X POST https://<domain>/api/dev/login` → `404` (đăng nhập dev tắt ở production).
- [ ] `curl -s -o /dev/null -w "%{http_code}" -X POST https://<domain>/api/cron` → `401`.
- [ ] `curl -s -X POST -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron` → `200` với `"ok":true` (kèm `"idle":true` khi không có việc đến hạn).
- [ ] Đăng nhập bằng magic link (hoặc Google) → vào Onboarding, chọn 3 kỹ năng → Hồ sơ.
- [ ] Khám phá, Cây kỹ năng, Chi tiết kỹ năng có dữ liệu seed.
- [ ] Đăng bằng chứng: quay hoặc chọn video ngắn → tải lên không lỗi CORS/CSP (DevTools → Console) → trạng thái "chờ duyệt".
- [ ] GitHub → Actions → *cron* chạy xanh.
- [ ] Email gọi lại: nhờ một tài khoản khác lưu mẹo của bạn, đừng mở ứng dụng, chờ lượt cron sau đó ≥ 15 phút (hoặc tự gọi `/api/cron`) → nhận MỘT email; trong phản hồi cron có `jobs.emailOutbox.result.drain.sent`. Bấm "Hủy nhận bằng một chạm" → trang xác nhận → sau khi bấm, `user.notificationPrefs` trả `emailActivity: false`.
- [ ] `curl -s -o /dev/null -w "%{http_code}" "https://<domain>/api/email/unsubscribe?t=khong-hop-le-000000000000"` → `400`.
- [ ] Web push (nếu đã đặt VAPID): bật thông báo trên Chrome Android / máy tính → `push.test` hiện thông báo trong vài giây; chạm vào mở đúng trang.
- [ ] Mở `https://<domain>/og/level-up/<proofId>` của một bằng chứng đã đạt → ảnh PNG có huy hiệu.

## 7. Thử vòng xác thực trên demo

Seed chỉ có tài khoản email giả (`*@demo.skillverse.local`), không nhận được magic link. Để thử nộp → người duyệt → lên cấp trên bản demo (đạt khi 2 người duyệt cùng đồng ý, hoặc 1 người duyệt tin cậy / biên tập viên đồng ý — `app_config.review_rules`), chọn một trong hai cách:
- Mời 2–3 người thật đăng nhập, mỗi người đạt cấp đủ để duyệt (tài khoản mới chưa đủ cấp duyệt — xem `skill_levels.min_reviewer_level`).
- Hoặc dùng **Preview** với đăng nhập dev bật (bước 4.4) và đăng nhập lần lượt bằng handle seed: `minhhoang`, `quocbao`, `thuha`, `ducanh`, `maianh`, `tuankiet`, `bientap` (biên tập viên).

## Chạy local (nhắc lại)

```bash
pnpm install
cp .env.example .env
pnpm db:up               # Postgres (cổng 5433) + MinIO (9000, console 9001)
pnpm db:deploy && pnpm db:seed
pnpm dev                 # http://localhost:3000
```

Build production cục bộ:
```bash
pnpm build
pnpm --filter @skillverse/web start
```
