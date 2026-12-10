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
   | `AUTH_FACEBOOK_ID`, `AUTH_FACEBOOK_SECRET`, `AUTH_ZALO_ID`, `AUTH_ZALO_SECRET` | Tùy chọn (Giai đoạn 4), xem mục 8 |
   | `PHONE_ENC_KEY`, `SMS_PROVIDER`, `SMS_HTTP_*` | Chỉ khi bật xác thực số điện thoại, xem mục 8 |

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

## 8. Giai đoạn 4 — tính năng sau cờ (mặc định TẮT)

Migration `0019` thêm tổ đội, xác thực số điện thoại và đăng nhập Zalo / Facebook. **Triển khai migration này không đổi hành vi nào**: mọi thứ nằm sau cờ `app_config.features` (mặc định `{"groups": false, "phone_verification": false}`) hoặc sau khóa môi trường. `app.features` (công khai) trả cờ hiệu lực cho giao diện.

| Cờ | Bật bằng | Ghi chú |
| --- | --- | --- |
| `groups` | Biên tập viên gọi `admin.setFeature({ key: "groups", value: true })` (hoặc `UPDATE app_config SET value = value \|\| '{"groups": true}' WHERE key = 'features'`) | Tổ đội 2–5 người theo kỹ năng. Giới hạn ở `app_config.squad_rules`. |
| `phone_verification` | `admin.setFeature({ key: "phone_verification", value: true })` — **chỉ bật SAU khi đã cấu hình và thử kênh SMS bên dưới** | Bật rồi thì mọi tài khoản chưa xác thực số KHÔNG đăng được nội dung công khai (`PHONE_REQUIRED`). |
| `zalo_login` | Đặt đủ `AUTH_ZALO_ID` + `AUTH_ZALO_SECRET` rồi Redeploy | Tự động, không sửa qua API. |
| `facebook_login` | Đặt đủ `AUTH_FACEBOOK_ID` + `AUTH_FACEBOOK_SECRET` rồi Redeploy | Tự động, không sửa qua API. |

Seed local (`pnpm db:seed`) bật sẵn `groups` và tạo một tổ mẫu để dựng giao diện; production không chạy seed nên vẫn tắt.

### Xác thực số điện thoại ở lần đăng công khai đầu tiên

**Vì sao có:** theo tóm tắt của các hãng luật về Nghị định 147/2024, chỉ tài khoản đã xác thực bằng số di động Việt Nam mới được đăng bài / bình luận. Đây là nguồn thứ cấp — **cần luật sư xác nhận trước khi bật** (xác thực ở lần đăng đầu tiên có đủ không; tự đánh dấu mốc và nút Lưu có tính là "đăng" không). Mã nguồn đã sẵn, cờ để tắt.

**Cần một hợp đồng với nhà cung cấp thật.** Gửi OTP ở Việt Nam đi qua SMS brandname hoặc Zalo ZNS; cả hai thường đòi **pháp nhân** (giấy đăng ký kinh doanh, đăng ký tên định danh / mẫu tin với nhà mạng hoặc Zalo OA đã xác thực) và tính tiền theo từng tin. Chưa có hợp đồng thì chưa bật được cờ này trên production. Giá chưa xác nhận được — hỏi báo giá trước.

1. Đặt `PHONE_ENC_KEY` = `openssl rand -base64 32` (đánh dấu *Sensitive*). Trống thì dùng `AUTH_SECRET`. **Không bao giờ đổi khóa này** sau khi đã có người xác thực: số điện thoại lưu dạng mã hóa AES-256-GCM + HMAC bằng khóa dẫn xuất từ nó; đổi khóa thì không hiện được bản che và mất khả năng chặn một số dùng cho hai tài khoản.
2. Chọn kênh gửi:
   - `SMS_PROVIDER=console`: không gửi gì, in mã ra log server. Chỉ để tự thử (Preview / local). Trên production nếu để trống `SMS_PROVIDER` thì kênh TẮT (`phone.start` trả `SMS_FAILED`) — không bao giờ lặng lẽ in mã ra log thật.
   - `SMS_PROVIDER=http`: gọi `POST SMS_HTTP_URL` với thân JSON dựng từ `SMS_HTTP_BODY`. Đổi nhà cung cấp chỉ cần đổi biến môi trường, không sửa mã:

     | Biến | Ý nghĩa |
     | --- | --- |
     | `SMS_HTTP_URL` | Endpoint gửi tin của nhà cung cấp (https). |
     | `SMS_HTTP_AUTH` | Giá trị header `Authorization`, vd. `Bearer <token>` hoặc `Basic <base64>`. |
     | `SMS_HTTP_HEADERS` | Header bổ sung dạng JSON, vd. `{"access_token":"<OA token>"}`. |
     | `SMS_HTTP_BODY` | Mẫu thân JSON. Chỗ giữ chỗ: `{{to}}` (+84912345678), `{{to_plain}}` (84912345678), `{{to_local}}` (0912345678), `{{text}}` (câu tin không dấu), `{{code}}` (6 số), `{{ttl}}` (phút). Mặc định `{"to":"{{to}}","text":"{{text}}"}`. |
     | `SMS_HTTP_OK_PATTERN` | Regex phải khớp thân phản hồi mới coi là gửi được (nhiều nhà cung cấp trả HTTP 200 cả khi lỗi), vd. `"error"\s*:\s*0`. |

     Ví dụ hình dạng cho một nhà cung cấp gửi theo mẫu (kiểu Zalo ZNS — tên trường là của từng nhà cung cấp, đọc tài liệu của họ):
     `SMS_HTTP_BODY={"phone":"{{to_plain}}","template_id":"<id mẫu OTP>","template_data":{"otp":"{{code}}"}}`.
     Lưu ý: token của Zalo OA hết hạn và phải làm mới định kỳ; ứng dụng không tự làm việc đó — nếu dùng ZNS trực tiếp cần một dịch vụ trung gian giữ token, hoặc dùng nhà cung cấp có API key cố định.
3. Redeploy, rồi thử trên Preview: đăng nhập → `phone.start` → nhận mã → `phone.verify`. Kiểm tra log không có số điện thoại đầy đủ (ứng dụng chỉ ghi tên nhà cung cấp + thông điệp lỗi).
4. Bật cờ: `admin.setFeature({ key: "phone_verification", value: true })`. Tắt lại bất cứ lúc nào bằng `value: false` — số đã xác thực vẫn được giữ.
5. Chỉnh giới hạn ở `app_config.phone_rules` (mã hạn 5 phút, 5 lần nhập, gửi lại sau 60 giây; mỗi người 3 lần gửi / giờ và 6 / ngày, mỗi số 4 / ngày, mỗi IP 10 / giờ). Mỗi tin là tiền thật: đừng nới các trần này khi chưa cần.

Dữ liệu lưu: `users.phone_e164_enc` (mã hóa), `users.phone_hash` (HMAC, duy nhất), `users.phone_verified_at`. API không bao giờ trả số đầy đủ — chỉ bản che `•••• ••• 123` cho chính chủ (`phone.status`). Xóa tài khoản thì ba cột này bị xóa trắng. Chỉ nhận số di động Việt Nam (+84). Chưa có luồng đổi số: cần đổi thì biên tập viên xóa ba cột của tài khoản đó trong DB để người dùng xác thực lại.

### Đăng nhập Facebook

1. https://developers.facebook.com → **My Apps → Create App** → loại *Consumer* (hoặc use case "Authenticate and request data from users with Facebook Login").
2. **Facebook Login → Settings → Valid OAuth Redirect URIs**: `https://<domain>/api/auth/callback/facebook` (local: `http://localhost:3000/api/auth/callback/facebook`).
3. **App settings → Basic**: lấy *App ID* → `AUTH_FACEBOOK_ID`, *App Secret* → `AUTH_FACEBOOK_SECRET`. Điền Privacy Policy URL, Data Deletion (URL hướng dẫn xóa dữ liệu) và App Domain — Meta đòi các mục này trước khi cho chuyển **Live**.
4. Ứng dụng chỉ xin quyền `public_profile` (không xin `email`) nên không cần App Review cho quyền nâng cao; vẫn phải chuyển app sang chế độ **Live** thì người ngoài danh sách tester mới đăng nhập được. Meta có thể yêu cầu xác minh doanh nghiệp tùy thời điểm — kiểm tra trong App Dashboard.
5. Đặt hai biến trên Vercel rồi **Redeploy** (CSP `form-action` được chốt lúc build).

### Đăng nhập Zalo — CHƯA KIỂM CHỨNG

> **Chưa kiểm chứng với tài liệu chính thức.** Trang developers.zalo.me chỉ hiển thị bằng JavaScript nên lúc viết mã không đọc tự động được. Provider trong `packages/api/src/auth/providers.ts` viết theo hình dạng Social API v4 đã biết và đã chạy thông với **Zalo giả lập** qua lõi Auth.js (test `packages/api/test/scale.test.ts`), nhưng CHƯA từng gọi máy chủ Zalo thật. Trước khi công bố nút Zalo, hãy mở tài liệu trong trình duyệt và đối chiếu từng dòng dưới đây, rồi thử đăng nhập thật trên Preview.

Những gì mã đang giả định (đối chiếu với developers.zalo.me → Tài liệu → Social API → "User Access Token v4" và "Thông tin người dùng"):

| Bước | Giả định |
| --- | --- |
| Xin quyền | `GET https://oauth.zaloapp.com/v4/permission?app_id=<id>&redirect_uri=<callback>&code_challenge=<S256>&state=<state>` (Auth.js gửi thêm `client_id`, `response_type=code`, `code_challenge_method=S256` — giả định Zalo bỏ qua tham số thừa). |
| Đổi mã | `POST https://oauth.zaloapp.com/v4/access_token`, header `secret_key: <khóa bí mật>`, thân form `app_id`, `code`, `grant_type=authorization_code`, `code_verifier`. Phản hồi JSON `access_token`, `refresh_token`, `expires_in` (chuỗi); lỗi vẫn là HTTP 200 kèm `error` / `error_name` / `error_description`. |
| Hồ sơ | `GET https://graph.zalo.me/v2.0/me?fields=id,name`, header `access_token: <token>` và `appsecret_proof: HMAC-SHA256(access_token, khóa bí mật)` dạng hex. Phản hồi `{ id, name, error: 0 }`; `id` là id theo ứng dụng. |
| PKCE | `code_challenge` = base64url không đệm của SHA-256(`code_verifier`). |

Thiết lập:

1. https://developers.zalo.me → **Thêm ứng dụng mới** → điền tên, danh mục. Lấy *ID ứng dụng* → `AUTH_ZALO_ID`, *Khóa bí mật của ứng dụng* → `AUTH_ZALO_SECRET`.
2. **Đăng nhập → Web**: thêm *Home URL* `https://<domain>` và *Callback URL* `https://<domain>/api/auth/callback/zalo`. Xác thực domain nếu được yêu cầu (đặt file / thẻ meta theo hướng dẫn của Zalo).
3. Ứng dụng mới ở trạng thái thử nghiệm: thường chỉ quản trị viên / người thử được thêm trong mục **Vai trò** mới đăng nhập được. Muốn mọi người dùng được thì phải **kích hoạt** ứng dụng và gửi xét duyệt quyền truy cập thông tin người dùng (tên). Điều kiện xét duyệt và việc có cần tài khoản doanh nghiệp hay không: đọc trang quản lý ứng dụng — chưa kiểm chứng.
4. Zalo có thể chặn hoặc hạn chế cuộc gọi API từ IP ngoài Việt Nam tùy cấu hình ứng dụng. Function của Vercel chạy ở `sin1` (Singapore): nếu bước đổi mã lỗi, kiểm tra mục cài đặt IP / khu vực của ứng dụng. Chưa kiểm chứng.
5. Đặt hai biến trên Vercel rồi **Redeploy**. Thiếu một trong hai biến thì provider không được đăng ký và nút không hiện.

Chung cho Facebook và Zalo:

- **Không lấy email, không lưu ảnh đại diện, không lưu access token.** Tài khoản tạo ra có `users.email = NULL` nên không bao giờ tự liên kết với (hay chiếm) tài khoản khác theo một email chưa xác minh. Hệ quả: người đăng nhập bằng Zalo / Facebook không nhận email gọi lại và bản tin tuần (web push và thông báo trong ứng dụng vẫn có); cùng một người đăng nhập bằng email và bằng Zalo sẽ là HAI tài khoản — chưa có chức năng gộp.
- `login_complete` ghi `method = "facebook" | "zalo"`; `admin.metrics` tự có thêm hai dòng.
- CSP: chỉ thêm nguồn của hai bên vào `form-action`, và chỉ khi đã đặt khóa. Nếu nút đăng nhập bị trình duyệt chặn chuyển hướng (Console báo `form-action`), thêm tên miền trung gian mà họ chuyển tới vào `socialLoginFormTargets` trong `apps/web/lib/server/security-headers.ts`.

## Khi vượt gói miễn phí

Bản demo chạy trên Vercel Hobby + Neon Free + R2 + GitHub Actions. Các con số dưới đây là của nhà cung cấp tại thời điểm viết — **kiểm tra lại trang giá trước khi quyết định**.

### Rời Vercel Hobby

Vercel Hobby chỉ dành cho mục đích **phi thương mại**. Phải rời trước bất kỳ hình thức kiếm tiền nào (quảng cáo, thu phí, tài trợ gắn với sản phẩm), kể cả khi lưu lượng còn nhỏ. Hai lối đi:

**A. Vercel Pro (ít việc nhất).** Khoảng 20 USD / tháng cho mỗi thành viên nhóm.

- Mã nguồn, `apps/web/vercel.json`, region, biến môi trường: giữ nguyên (chuyển project sang team Pro).
- Cron: có thể giữ GitHub Actions như hiện nay, hoặc chuyển sang Vercel Cron (Pro cho phép lịch dày hơn Hobby). Nếu chuyển: thêm `crons` vào `vercel.json` trỏ tới `/api/cron`; Vercel Cron gọi bằng **GET** kèm `Authorization: Bearer $CRON_SECRET`, trong khi route hiện chỉ có `POST` — phải thêm handler `GET` dùng chung logic. Đừng tăng tần suất chỉ vì được phép: cron dày giữ Neon thức (xem D76).
- `maxDuration`: Pro cho phép function chạy lâu hơn; `/api/cron` đang đặt 60 giây, đủ dùng.
- Tối ưu ảnh: hiện gần như không dùng `next/image` cho ảnh ngoài, nên hạn mức tối ưu ảnh chưa phải vấn đề.

**B. Cloudflare (Workers, qua bộ chuyển đổi OpenNext `@opennextjs/cloudflare`).** Rẻ hơn khi lớn, hợp với R2 sẵn có, nhưng là một đợt chuyển đổi thật sự — cần thử kỹ trên nhánh riêng:

| Hạng mục | Phải đổi gì |
| --- | --- |
| Build / deploy | Thêm `@opennextjs/cloudflare` + `wrangler`; bỏ `vercel.json`. Kiểm tra bộ chuyển đổi đã hỗ trợ đúng phiên bản Next.js đang dùng (16) trước khi bắt tay. |
| `runtime` | Ba route đặt `export const runtime = "nodejs"` (`/api/trpc`, `/api/cron`, `/api/email/unsubscribe`) vì dùng `pg`, `nodemailer`, `web-push`. Trên Workers không có Node runtime đầy đủ — chạy bằng cờ `nodejs_compat`. Không đổi sang `edge`. |
| Postgres | `pg` + `@prisma/adapter-pg` mở kết nối TCP. Trên Workers nên đi qua Hyperdrive, hoặc đổi sang driver HTTP / WebSocket của Neon (`@prisma/adapter-neon`). Phải chạy lại toàn bộ test router sau khi đổi adapter. |
| Email | `nodemailer` (SMTP) là phần dễ hỏng nhất trên Workers. Phương án chắc ăn: thay `lib/server/email.ts` bằng lời gọi HTTP API của nhà cung cấp email (Resend có sẵn) — chỉ một file, interface `EmailSender` giữ nguyên. |
| Web push | Thư viện `web-push` dùng `https` + `crypto` của Node; cần thử với `nodejs_compat`, nếu không chạy thì thay bằng bản cài đặt VAPID trên Web Crypto. Interface `PushSender` giữ nguyên. |
| Cron | Giữ GitHub Actions (không phải đổi gì), hoặc dùng Cron Triggers của Workers gọi cùng logic `runCron`. |
| Tối ưu ảnh | `next/image` không có bộ tối ưu sẵn như trên Vercel: đặt `images.unoptimized` hoặc cấu hình Cloudflare Images. |
| Biến môi trường | Chuyển toàn bộ sang `wrangler secret` / vars. Các biến `NEXT_PUBLIC_*` và các biến CSP đọc lúc build (`S3_*`, `AUTH_GOOGLE_ID`, `AUTH_FACEBOOK_*`, `AUTH_ZALO_*`) phải có mặt cả lúc build. `VERCEL_ENV` không còn: `devLoginEnabled` dựa vào nó để tắt đăng nhập dev trên production — **không đặt `AUTH_DEV_LOGIN` ở môi trường thật**. |
| IP người dùng | Giới hạn tần suất đọc `x-forwarded-for` (Vercel đặt). Trên Cloudflare dùng `CF-Connecting-IP`: sửa `clientIpFromHeaders` (packages/api) và `clientIp` (apps/web/lib/server/request.ts). |
| `after()` | Xả web push sau response dùng `after()` của Next; kiểm tra bộ chuyển đổi nối nó vào `waitUntil`. Cron vẫn gửi bù nếu không. |

Khuyến nghị: chọn A khi cần hợp lệ hóa nhanh; chỉ xét B khi hóa đơn Vercel thành vấn đề.

### Neon — khi nào lên gói trả phí

Gói miễn phí (tại thời điểm viết): khoảng 100 CU-giờ tính toán mỗi tháng cho mỗi project và 0,5 GB lưu trữ; database tự ngủ khi không có truy vấn. Theo dõi ở Neon Console → **Usage**. Lên gói trả phí (tính theo mức dùng) khi gặp một trong các dấu hiệu:

- **CU-giờ vượt ~70% hạn mức trước ngày 20 hằng tháng.** Nguyên nhân thường là database không được ngủ: cron (đã giảm còn mỗi giờ và thoát sớm khi không có việc — D76), người dùng rải đều cả ngày, hoặc bot quét trang công khai. Hết hạn mức thì database bị tạm dừng tới đầu tháng — toàn bộ ứng dụng ngừng.
- **Lưu trữ vượt ~0,4 GB.** Bảng lớn nhanh nhất là `events` (analytics tự lưu) và `notifications`; có thể xóa `events` cũ hơn vài tháng trước khi trả tiền.
- **Người dùng thấy trễ 1–2 giây ở request đầu sau quãng vắng** (database thức dậy) và điều đó ảnh hưởng tỉ lệ ở lại — gói trả phí cho phép tắt tự ngủ hoặc đặt mức tính toán tối thiểu.
- **Cần khôi phục theo thời điểm dài hơn** (gói miễn phí chỉ giữ lịch sử ngắn) — nên có trước khi dữ liệu người dùng thật trở nên đáng kể.
- **Lỗi hết kết nối** dù đã dùng chuỗi pooled và `DATABASE_POOL_MAX=5`.

Không cần đổi mã khi nâng gói: cùng chuỗi kết nối. Các dịch vụ khác có trần riêng: Resend 100 email / ngày (`email_rules.daily_cap`), R2 10 GB lưu trữ miễn phí (video đã có dọn tự động D88 / D98), GitHub Actions cho cron gần như không đáng kể.

## Zalo Mini App (ghi chú, chưa làm)

Điều kiện tiên quyết: Zalo yêu cầu **xác minh doanh nghiệp** (pháp nhân + Zalo OA đã xác thực) trước khi phát hành Mini App. Chưa có pháp nhân thì chưa phát hành được — chỉ nên bắt đầu sau khi có.

Mini App là một ứng dụng web chạy trong WebView của Zalo với SDK riêng (`zmp-sdk`), không phải trang Next.js: không có server-side rendering, không có service worker / web push, đăng nhập và điều hướng đi qua SDK.

**Dùng lại được (không viết lại):**

- Toàn bộ API tRPC ở `packages/api` — Mini App gọi `https://<domain>/api/trpc` với header `Authorization: Bearer <session_token>` (cùng `auth_sessions` với web; `createContextFromHeaders` đã nhận Bearer từ đầu — kiến trúc vốn chuẩn bị cho app di động).
- Toàn bộ logic nghiệp vụ `packages/domain` và schema Zod `packages/validation` (dùng lại cả ở client để kiểm tra form).
- Database, cron, kho video R2 (upload bằng presigned URL vẫn dùng được nếu WebView cho phép `PUT` tới R2 — cần thêm origin của Mini App vào CORS của bucket).
- Kiểu dữ liệu: `RouterInputs` / `RouterOutputs` xuất từ `@skillverse/api`.

**Phải xây mới:**

- Giao diện: viết lại bằng React trong khung Mini App (ZaUI hoặc bộ thành phần riêng). Các component của `apps/web` phụ thuộc Next.js (`next/link`, server components, `next/font`) nên không bê nguyên sang được; token thiết kế và SVG bạn đồng hành dùng lại được.
- Đăng nhập: không dùng luồng chuyển hướng của Auth.js. Cần một route mới, vd. `POST /api/auth/zalo-miniapp`: nhận access token do SDK cấp (`getAccessToken`), server gọi Zalo Graph xác minh và lấy id người dùng, rồi `startSession` như Google One Tap (`packages/api/src/auth/googleOneTap.ts` là mẫu). Lưu ý id người dùng Zalo là **theo từng ứng dụng**: id trong Mini App khác id của ứng dụng "Đăng nhập Zalo" trên web, nên muốn cùng một tài khoản phải liên kết qua số điện thoại đã xác thực hoặc theo cơ chế liên kết ứng dụng của Zalo (chưa kiểm chứng).
- CORS cho `/api/trpc`: hiện chỉ phục vụ cùng nguồn. Phải cho phép origin của Mini App và KHÔNG dùng cookie (chỉ Bearer).
- Quay video: `MediaRecorder` trong WebView của Zalo không đảm bảo có; dùng API camera / chọn video của SDK rồi tải lên R2.
- Thông báo: không có web push; thay bằng tin ZNS / thông báo của OA (tốn phí, cần mẫu được duyệt). `PushSender` và `enqueuePush` là chỗ cắm.
- Số điện thoại: SDK có API xin số điện thoại người dùng (cần quyền được duyệt) — có thể thay bước OTP, nhưng phải xác minh token phía server trước khi ghi `phone_verified_at`.
- Chia sẻ, deep link, thanh toán: theo SDK; phần ảnh OG (`app/og/**`) vẫn dùng cho liên kết mở ngoài Zalo.
- Quy trình: đăng ký Mini App, kiểm duyệt nội dung của Zalo trước mỗi lần phát hành; mạng xã hội có nội dung người dùng tạo thường bị hỏi về kiểm duyệt.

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
