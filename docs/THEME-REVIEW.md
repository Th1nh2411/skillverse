# Rà soát giao diện SkillVerse và hướng tinh chỉnh

Ngày 10/12/2026. Phạm vi: `apps/web`, 390px và 360px, cả giao diện sáng và tối. Ảnh chụp trước/sau của khoảng 70 màn nằm ngoài repo (thư mục scratchpad của phiên làm việc); tài liệu này ghi lại nhận xét, quyết định và bộ token đang dùng.

Nguồn đối chiếu: `.claude/skills/skillverse-ui/SKILL.md` (bản sắc: sổ tay thực địa, một điểm nhấn là huy hiệu thêu, ít chữ), `PROMPT.md` (quy tắc bắt buộc), Web Interface Guidelines (danh sách kiểm a11y), và các nguyên tắc tương tác (phản hồi khi nhấn, ease-out, sheet).

## 1. Rà soát (trước khi sửa)

### Điều đang tốt, giữ nguyên

- **Huy hiệu vải thêu** là thứ duy nhất "diễn": hình khiên/lục giác theo danh mục, viền khâu, chỉ theo độ hiếm. Không màn nào có trang trí cạnh tranh với nó.
- **Giao diện tối** đúng tinh thần rừng đêm: nền xanh rêu đậm `#0e1611`, bề mặt sáng dần, không phải `#111`.
- **Ít chữ**: luật lệ nằm sau ⓘ, trạng thái bằng biểu tượng + số, không nhãn in hoa, không chuỗi nối bằng dấu chấm giữa.
- **Tương phản chữ**: mọi cặp chữ/nền đã đạt AA ở cả hai giao diện (thấp nhất `muted` trên `surface-3`: 4,85:1 sáng, 5,9:1 tối).
- Vùng chạm ≥ 44px, `aria-label` cho nút chỉ có icon, `<dialog>` gốc cho sheet, `prefers-reduced-motion` cho chuỗi khâu huy hiệu.
- Hình minh họa nét tay cùng một độ dày nét với icon lucide; màn trống là lời mời hành động.

### Vấn đề, xếp theo mức ảnh hưởng

**Cao**

1. **Giao diện sáng mất niềm vui.** Nút chính là khối nâu `#8a4f08` chữ trắng. Đúng tương phản (6,3:1) nhưng nặng và buồn; cả trang chỉ còn nâu trên be, gần với "kem + đất nung" mà skill đã cấm. Giao diện tối dùng hổ phách sáng `#e9a23b` mực đậm, nên hai giao diện trông như hai sản phẩm khác nhau. Nguyên nhân: một token `accent` phải vừa làm **chữ** (cần đậm trên giấy) vừa làm **nền nút** (nên sáng).
2. **Nút chính bị tắt trông như nút phụ đang bật.** `opacity-50` biến nâu thành be nhạt (sáng) và hổ phách thành nâu sẫm (tối); chữ trên đó chỉ còn 2,3:1 và 2,9:1. Gặp ở Gửi video, Duyệt, Đề xuất, Onboarding, nút gửi tin nhắn.
3. **Viền ô nhập gần như vô hình.** `border` trên `surface`: 1,59:1 (sáng), 1,64:1 (tối). WCAG 1.4.11 yêu cầu 3:1 cho ranh giới điều khiển. Ở giao diện tối, ô email, ô tìm kiếm, ô ghi chú chìm hẳn vào nền. Placeholder dùng `muted/70`: 3,1–3,3:1 ở giao diện sáng (không đạt 4,5).
4. **Ô nhập chữ 14–15px làm iOS Safari tự phóng to khi chạm** (mọi ô: email, tìm kiếm, ghi chú, tin nhắn, bình luận).
5. **Hơn một hành động chính trên cùng màn.** Trang chủ / hồ sơ: "Xong rồi" (nút chính) + nút "+" hổ phách ở thanh dưới + chấm thông báo, cùng một màu, cùng cỡ. Gửi video là việc *tùy chọn* (D73) nhưng lại là thứ nổi nhất thanh điều hướng. Hồ sơ người khác: "Theo dõi" và "Gửi đề nghị" đều là nút chính.
6. **Trùng `id="birth-year"`** trên màn onboarding (form bước tuổi + form trong sheet tuổi đang đóng): nhãn trỏ nhầm, HTML không hợp lệ.

**Trung bình**

7. **Không có phản hồi khi nhấn.** Chỉ đổi màu nền (`transition-colors`), trên cảm ứng gần như không thấy. Không nút nào lún.
8. **Bo góc tùy hứng**: 9 giá trị (6, 7, 9, 10, 12, 14, 16, 20, 22px) không theo thứ bậc.
9. **Cỡ chữ tùy hứng**: 15 cỡ viết tay (`text-[11px]` … `text-[34px]`), trong đó 11px dùng cho nhãn thanh điều hướng và giờ tin nhắn; tiêu đề Bitter đặt `leading-[1.1]` làm dấu chồng (Ế, ặ) chạm dòng trên khi xuống dòng.
10. **Nút phụ ở giao diện sáng** là khối xám `surface-3` không viền, đọc như nút bị tắt (đặt cạnh nút chính bị tắt thì không phân biệt được).
11. **Sheet**: nền `surface-2` xám hơn trang ở giao diện sáng (lớp nổi lại tối hơn lớp dưới); không `overscroll-behavior`, nội dung dài không cuộn được trong sheet; nền mờ bật tức thì.
12. **Skeleton**: `animate-pulse` không dừng khi `prefers-reduced-motion`; khung chờ chung không giống bố cục màn nào nên vẫn nhảy khi nội dung về.
13. **Bong bóng tin nhắn của mình** là khối hổ phách đặc: màu của hành động chính bị dùng cho nội dung.
14. **Ô chọn ngày ở Trao đổi** ép `color-scheme: dark` nên lịch tối trên giao diện sáng.
15. **Thẻ danh mục / thẻ "Hiếm nhất"** lẫn lộn: cái có viền không nền, cái có nền không viền.

**Thấp**

16. `...` thay vì `…` ở nhãn đang tải ("Đang gửi", "Đang lưu"); placeholder không kết thúc bằng `…`.
17. Thiếu `touch-action: manipulation`, `text-wrap: balance` cho tiêu đề, `translate="no"` cho tên thương hiệu, `spellCheck={false}` cho ô email.
18. Rãnh thanh tiến độ (`surface-3` trên nền: 1,2–1,5:1) mờ; chấp nhận được vì luôn có số "3/5" đi kèm, đã thêm viền mảnh cho thanh XP.
19. `transition-all` ở một chỗ.

### Cảm giác "AI làm" còn sót

Không có gradient, bóng đổ mặc định hay thẻ đồng phục. Điểm duy nhất gần mặc định là giao diện sáng (be + nâu). Phần còn lại là các lỗi *nhất quán* (bo góc, cỡ chữ, trạng thái) hơn là lỗi phong cách.

## 2. Đề xuất và quyết định

**Một hướng: "nhãn mật ong trên giấy sổ tay".** Giữ nguyên khái niệm của chủ sản phẩm; chỉ làm nó nhất quán và vui hơn:

- Huy hiệu thêu vẫn là điểm nhấn duy nhất. Không thêm trang trí mới.
- Tách vai trò hổ phách làm hai: **`accent`** = chữ, đường, chấm (đậm trên giấy, sáng trên rừng đêm) và **`honey`** = *nền* của hành động chính và dấu "đã xác nhận", luôn đi với mực đậm `on-honey`. `honey` gần như cùng một màu ở hai giao diện, đúng màu chỉ thêu "huyền thoại", nên nút chính trông như một miếng nhãn cùng chất liệu với huy hiệu.
- Nút chính có **mép dưới đậm 2px** (nhãn dập nổi), nhấn thì lún. Đây là chi tiết vật liệu duy nhất ngoài huy hiệu, và nó đáp lại thao tác chứ không trang trí.
- Mỗi màn một nút mật ong. Mọi thứ khác là giấy có viền hoặc chỉ chữ.

### Bảng màu (vai trò → giá trị, tương phản)

| Token | Vai trò | Tối | Sáng |
| --- | --- | --- | --- |
| `bg` | nền trang | `#0e1611` | `#eceadf` |
| `surface` | thẻ, ô nhập | `#16211a` | `#f8f6ef` (cũ `#f6f4ec`) |
| `surface-2` / `surface-3` | hover, rãnh, nền nút tắt | `#1e2b23` / `#27372d` | `#e2dfd2` / `#d6d2c2` |
| `sheet` (mới) | lớp nổi | `#1e2b23` | `#f8f6ef` |
| `border` | chia khối (trang trí) | `#33463a` | `#c5c1ae` |
| `border-strong` | viền ô nhập, vòng trạng thái | `#6b8171` (cũ `#4a5f50`; 2,4 → **3,95:1** trên surface) | `#7d7a68` (cũ `#9d9a88`; 2,6 → **4,0:1**) |
| `text` | chữ | `#f1eee4` (15,9:1) | `#1c241e` (13,2:1) |
| `muted` | chữ phụ | `#a9b5a6` (≥ 5,9:1) | `#4d584f` (≥ 4,9:1) |
| `faint` (mới) | placeholder | `#8b9889` (5,5:1) | `#667067` (cũ 3,3 → **4,8:1**) |
| `accent` | chữ / đường hổ phách | `#e9a23b` (8,5:1) | `#8a4f08` (5,4:1) |
| `honey` + `on-honey` (mới) | nền nút chính + mực | `#e9a23b` + `#1a1406` (8,5:1) | `#f0a530` + `#2a1c02` (**8,0:1**; cũ nâu `#8a4f08` + trắng 6,3:1) |
| `honey-edge` (mới) | mép dưới nút | `#a96f17` | `#a86a08` (3,7:1 trên nền) |
| `btn` + `btn-line` (mới) | nút phụ | `#27372d` + `#3d5245` | `#f8f6ef` + `#a5a18d` |
| `teal` / `teal-soft` | xác thực | `#5cc2b0` / `#16302b` | `#19685c` / `#d6e6df` |
| `danger` / `danger-soft` (mới) | báo cáo, lỗi | `#e8735a` / `#33201a` | `#a63d27` / `#f3dcd4` |

Nút chính bị tắt: nền `surface-3`, chữ `muted` (4,9:1 sáng, 5,9:1 tối), không mép. Trước đây 2,3:1 và 2,9:1.

### Chữ

Bốn họ chữ, bốn vai trò (đều có subset `vietnamese`; chủ sản phẩm chọn từ bảng mẫu để có cảm giác RPG bụi bặm, D107):

- **Be Vietnam Pro** (`font-sans`): mọi nội dung, nút, nhãn.
- **Grenze** (`font-display`, 600 và 800): mọi tiêu đề. 800 cho h1 / hero, 600 cho h2 / h3 và tên dòng (quy tắc `:is(h2, h3).font-display` trong `globals.css`). Grenze hẹp và mảnh hơn Bitter / Baloo nên ba cỡ tiêu đề nhỉnh hơn một bậc (24 / 30 / 38) và chiều cao dòng 1,15–1,2; đã kiểm dấu chồng (ắ, ố, ữ) ở tiêu đề nhiều dòng tại 360px. Không đặt `leading-none` cho tiêu đề có thể xuống dòng.
- **Alegreya SC** (`font-label`, 700 / 800): nhãn kiểu danh hiệu, CHỈ cho nghề trên thẻ nhân vật, tên huy hiệu / mốc trên áo khoác, tên vùng trên bản đồ. Không dùng cho nội dung, nút, hay cỡ dưới 13px.
- **Mansalva** (`font-hand`, 400): chữ viết tay CHỈ cho điểm nhấn: ghi chú mẹo, nhãn phấn của mốc tự đánh dấu, lời bạn đồng hành. Không dùng cho nội dung dài hay nút.

Alegreya SC và Mansalva không preload (chỉ tải khi màn có dùng). Thẻ chia sẻ OG (`app/og/**`) chỉ nhúng Be Vietnam Pro (TTF trong `app/og/fonts`), không phụ thuộc font tiêu đề nên không đổi.

5 cỡ nội dung + 3 cỡ tiêu đề, khai báo trong `@theme` kèm chiều cao dòng:

| Lớp | Cỡ / dòng | Dùng cho |
| --- | --- | --- |
| `text-caption` | 12 / 1,4 | nhãn nhỏ nhất (không còn 11px) |
| `text-meta` | 13 / 1,45 | số liệu, thời gian |
| `text-sm` | 14 / 1,5 | mô tả, nút vừa |
| `text-body` | 15 / 1,5 | nội dung |
| `text-lead` | 17 / 1,35 | tên mốc, tiêu đề khối |
| `text-title` | 24 / 1,2 | tiêu đề phụ (Grenze) |
| `text-display` | 30 / 1,17 | tiêu đề màn (Grenze) |
| `text-hero` | 38 / 1,15 | trang chào, đăng nhập |

Ô nhập luôn 16px (chặn iOS phóng to). Số liệu dùng `tabular`.

### Bo góc, bóng, khoảng cách

- Bo góc 5 bậc: `rounded-tag` 6 (nhãn), `rounded-ctl` 12 (nút vừa, hàng bấm), `rounded-btn` 14 (nút lớn, ô nhập), `rounded-card` 16 (thẻ), `rounded-hero` 22 (dải tiêu đề, sheet); `rounded-full` cho chip và avatar.
- Bóng: chỉ `--shadow-float` cho lớp nổi (toast, sheet). Thẻ không có bóng.
- Khoảng cách: lề trang 20px, khối cách nhau 24px, trong thẻ 12–16px, hàng danh sách cao ≥ 56px (giữ thang 4px sẵn có của Tailwind, không thêm token).

### Quy tắc thành phần

- **Nút**: `primary` (mật ong, một cái mỗi màn), `secondary` (giấy có viền), `ghost` (chỉ chữ), `danger` (viền đỏ cam). Nhãn 1–3 từ. Cao 52px (lớn) hoặc 44px.
- **Ô nhập**: lớp `.field` dùng chung: viền `border-strong`, nền `surface`, focus = viền hổ phách + quầng 3px. Không tự viết viền/outline cho từng ô.
- **Chip**: giấy có viền; đang chọn = mực đặc (`bg-text text-bg`) cho bộ lọc, viền hổ phách + nền `accent-soft` cho lựa chọn nhiều mục.
- **Thẻ**: nền `surface` + viền `border`; chỉ thứ bấm được mới là khối. "Mốc tiếp" dùng viền `accent-line`.
- **Sheet**: `<dialog>`, nền `sheet`, bo `hero`, tiêu đề Bitter, cuộn bên trong, `overscroll-behavior: contain`.
- **Thanh dưới**: mục đang mở có viên nền `accent-soft` sau icon; nút gửi video là miếng giấy viền khâu (không còn là khối hổ phách).
- **Trạng thái**: đã xác nhận = miếng mật ong có đường khâu; tự đánh dấu = vòng viền; mốc tiếp = vòng hổ phách; chưa tới = vòng nét đứt.

### Chuyển động

- Chỉ đáp lại thao tác. Nhấn: `.pressable` lún `scale(0.97)` trong 120ms. Đổi màu 140ms.
- Sheet trượt lên 320ms theo đường cong ngăn kéo, nền mờ hiện dần 220ms. Toast rơi nhẹ từ trên 260ms.
- Khoảnh khắc lên cấp (khâu huy hiệu) giữ nguyên, là chuỗi duy nhất được "diễn".
- `prefers-reduced-motion`: tắt lún, skeleton đứng yên, chuỗi khâu hiện ngay trạng thái cuối.

## 3. Đã làm

- `app/globals.css`: bộ token trên, `.field`, `.pressable`, `.btn-honey`, `.skeleton`, chốt chặn reduced-motion, `touch-action`, `text-wrap: balance`.
- `components/ui/*`: nút, nút icon, sheet, toast, skeleton, thanh tiến độ, màn trống theo quy tắc mới.
- Toàn bộ màn: thay cỡ chữ và bo góc viết tay bằng lớp theo thang; ô nhập dùng `.field`; nền hổ phách chuyển sang `honey`; chip, thẻ danh mục, thẻ "Hiếm nhất" cùng một kiểu.
- Thứ bậc: thanh dưới hạ nút gửi video; hồ sơ người khác chỉ còn "Theo dõi" là nút chính; bong bóng tin nhắn của mình dùng `accent-soft`.
- Lỗi lặt vặt: `id` năm sinh riêng cho từng form, lịch theo đúng giao diện, nhãn đang tải có `…`, khung chờ giống bố cục thật.
- Việc tồn từ đợt trước: mốc của khách hiện trên cây kỹ năng; `milestone.syncGuest` chia lô 20; `login_start` chỉ gửi một lần cho mỗi lần đăng nhập bằng email.

## 4. Còn lại

- **Cần backend**: `components/milestone-rules.tsx` vẫn suy ra số người đồng ý bằng `min(2, minReviewers)`. Cần `requiredAgree` trong `skill.detail().levels[]` và trong dữ liệu màn gửi video (xem TODO trong file).
- **Đo lường**: một lần đăng nhập email nay ghi một `login_start` (`email_code` khi màn nhập mã hiện ra). Nếu người dùng bấm link trong email thì máy chủ vẫn ghi `login_complete` là `email`; bảng "Đăng nhập theo cách" nên gộp `email` và `email_code` thành một họ ở `admin.metrics`.
- Cây kỹ năng của khách: mốc trên máy đã hiện, nhưng trạng thái khóa/mở của kỹ năng con vẫn do máy chủ tính (khách chưa mở được kỹ năng con bằng mốc lưu tạm).
- Rãnh thanh mốc (`surface-3`) vẫn dưới 3:1; đang dựa vào số "X/5" đi kèm.
- Sheet chưa có chuyển động đóng (dialog gốc đóng tức thì) và chưa kéo để đóng.

## 5. Minh họa và lớp trò chơi "Sổ tay thám hiểm" (quy ước, chưa dựng tính năng)

Nền cho bốn thứ sắp làm: bạn đồng hành, áo khoác huy hiệu, bản đồ đường mòn, thẻ nhân vật. Tất cả là SVG nội tuyến, dùng token; không ảnh bitmap, không thư viện mới.

### Hai kiểu nét mang nghĩa

| Kiểu | Nghĩa | Nét | Lớp / token |
|---|---|---|---|
| **Khâu (stitch)** | cộng đồng đã xác nhận: bền, không tự gỡ được | 2.4, nét đứt đều `5 4`, đầu tròn, có nền vải | `.stroke-stitch`, `.edge-stitch`, `--dash-stitch`, `--dash-stitch-fine` |
| **Phấn (chalk)** | tự đánh dấu: phác nhanh, xóa được | 1.6, nét đứt không đều `7 2.5 3 2.5`, mờ 80%, **không tô nền** | `.stroke-chalk`, `.edge-chalk`, `--dash-chalk`, `--color-chalk` |

Cùng một hình (huy hiệu, chặng đường, vòng mốc) vẽ bằng hai kiểu này; không cần chữ "Đã xác nhận / Tự đánh dấu" bên cạnh. Chữ chỉ còn trong `aria-label` và sheet ⓘ.

### Độ dày nét và góc

- Nét chính `--stroke-art` 2; chi tiết, tia sáng, đường đồng mức `--stroke-art-fine` 1.6; viền huy hiệu và đường mòn chính `--stroke-art-bold` 2.4. Không dùng độ dày khác. Hình hiển thị dưới 32px dùng icon lucide (nét 2), không thu nhỏ minh họa.
- Đầu nét và góc nối luôn tròn (`round`). Không có góc nhọn, không nét thẳng tuyệt đối: đường dài vẽ bằng cung `q`/`t` hơi gợn như tay vẽ.
- Hình khối bo góc ≥ 3 đơn vị viewBox; bốn dáng huy hiệu (khiên, lục giác, tròn, vuông bo) là bốn dáng duy nhất cho "vật thể đạt được".
- Màu nét = `currentColor` (đặt bằng lớp chữ: `text-muted` cho cảnh nền, `text-text` cho nhân vật).

### Màu

- Vùng đất theo danh mục: nền `region-<danh mục>` (nhạt, chữ thường ≥ 11:1), nét và nhãn `region-<danh mục>-line` (≥ 4.7:1 trên nền vùng, ≥ 5.2:1 trên `bg`). Bốn vùng: `sinh-ton` rừng xanh, `ky-nang-di` đêm chàm, `thu-cong` gỗ nâu, `the-chat` đất nung; cùng tông với vải huy hiệu trong `lib/skill-visual.ts`. Biểu đồ radar của thẻ nhân vật dùng bốn màu `-line` này cho bốn trục.
- Mỗi hình tối đa: mực (currentColor) + giấy (`surface-2`) + **một** điểm màu (màu vùng, hoặc `teal`).
- **Mật ong (`honey`) chỉ dành cho huy hiệu đã khâu và nút chính.** Bạn đồng hành, bản đồ, thẻ nhân vật không tô mật ong; chỗ duy nhất sáng nhất trên màn vẫn là miếng huy hiệu.
- Bạn đồng hành (đã dựng, `components/game/companion`): là **vật thể** như miếng huy hiệu nên giữ màu ở cả hai giao diện (nhãn dán trên giấy / trên rừng đêm): nét `--cmp-ink`, bụng `--cmp-paper`, MỘT màu riêng của loài (thân = pha 36% với giấy, mảng đậm = 76%), phụ kiện dùng `--cmp-pop` (teal). Luôn vui hoặc tò mò; không có trạng thái buồn, đói, giận. Hợp đồng thay tranh: `components/game/companion/README.md`.
- Áo khoác huy hiệu cũng là vật thể: vải ô-liu cố định, mốc tự đánh dấu là nét phấn thợ may trên vải.

### Giấy, bóng, chiều sâu

- Không bóng đổ cho hình vẽ và thẻ. Chiều sâu = chồng lớp giấy (`bg` → `surface` → `surface-2`) và viền.
- Chỉ huy hiệu đã khâu có "độ dày": mép dưới 1–2 đơn vị màu `honey-edge` hoặc chỉ khâu, như miếng vải nổi trên áo. Phác phấn luôn phẳng.
- Vân giấy: chấm lưới thưa hoặc dòng kẻ bằng `border` ở độ mờ thấp, chỉ trên dải tiêu đề và nền bản đồ; không đặt dưới đoạn chữ dài.
- `--shadow-float` vẫn chỉ dành cho sheet và toast.

### Chuyển động cho khoảnh khắc ăn mừng

- Chỉ ba khoảnh khắc được "diễn": đánh dấu xong mốc (≤ 400ms), huy hiệu được khâu lên (chuỗi lên cấp hiện có, ≤ 2.5s, bỏ qua được bằng một chạm), bạn đồng hành lớn lên một bậc (≤ 900ms).
- Vào: `--ease-pop` cho vật thể nảy (huy hiệu, bạn đồng hành), `--ease-out` cho phần còn lại. Chỉ đổi `transform` và `opacity`; đường khâu chạy bằng `stroke-dashoffset`.
- Mỗi lần một thứ chuyển động; không pháo giấy phủ màn, không rung lắc lặp lại. Ngoại lệ duy nhất cho vòng lặp: bạn đồng hành thở rất nhẹ (co giãn 1–2%, 4,6s) và chớp mắt (mỗi ~5s) để trông đang sống; khi ăn mừng nhún ba nhịp rồi đứng yên. Tắt hết khi `prefers-reduced-motion`.
- `prefers-reduced-motion`: hiện ngay trạng thái cuối (đã có chốt chặn chung trong `globals.css`).
- Không dùng chuyển động để giục: không đếm ngược, không nhấp nháy đòi quay lại.

### Không làm

Xu, cửa hàng, máu/năng lượng, bảng xếp hạng, chuỗi ngày bị mất, bạn đồng hành buồn. Con số duy nhất được nhấn là số mốc.

## 6. Ngân sách chữ

Mục tiêu của chủ sản phẩm: càng ít chữ càng tốt, để hình, icon, màu và vị trí mang nghĩa; chữ là phương án dự phòng (và luôn còn trong tên truy cập).

Cách đếm: số từ (âm tiết) nhìn thấy được trên màn 390px, giao diện sáng, dữ liệu mẫu, kể cả thanh dưới; bỏ `sr-only`. Cột "màn đầu" là phần thấy ngay không cuộn.

| Màn | Trước (cả trang / màn đầu) | Sau |
|---|---|---|
| Chi tiết kỹ năng (đang luyện) | 149 / 123 | 137 / 113 |
| Trang chủ | 115 / 92 | 106 / 83 |
| Khám phá | 110 / 89 | 110 / 89 |
| Trang chủ của khách | 92 / 90 | 88 / 86 |
| Hồ sơ | 88 / 67 | 83 / 62 |
| Chi tiết kỹ năng (khách) | 88 / 88 | 88 / 88 |
| Cây kỹ năng (mở một nút) | 81 / 76 | 79 / 74 |
| Thử thách | 65 / 65 | 65 / 65 |
| Hồ sơ người khác | 62 / 59 | 62 / 59 |
| Gửi video | 54 / 54 | 52 / 52 |
| Thông báo | 25 / 25 | 25 / 25 |
| Đăng nhập | 21 / 21 | 21 / 21 |
| Chọn kỹ năng đầu tiên | 19 / 19 | 19 / 19 |
| Trạng thái video | 17 / 17 | 17 / 17 |

Nhận xét thật: ứng dụng vốn đã ít chữ (đa số màn dưới 90 từ, phần lớn là tên kỹ năng, tên mốc và nội dung người dùng viết). Đợt này chỉ cắt được 2–12 từ mỗi màn, ở những chỗ chữ lặp lại điều hình đã nói:

- "Mốc tiếp:" → lá cờ nhỏ màu hổ phách trước tên mốc (trang chủ, hồ sơ, cây kỹ năng, màn lên cấp).
- Nhãn "Đã xác nhận" / "Tự đánh dấu" dưới từng mốc → bỏ; vòng mốc đã phân biệt (miếng khâu mật ong và ✓ nét mảnh).
- Bảng tin: "xong mốc" → dấu ✓; "2/3 người đồng ý" → khiên + "2/3".
- Thẻ "Mốc tiếp": nút phụ "Nhờ xác nhận" → nút icon máy quay (màn chi tiết kỹ năng vẫn giữ chữ để dạy nghĩa của icon).
- Gửi video: "Tối đa 60 giây, 20 MB" → "≤ 60 giây · 20 MB".

Mọi chữ bị cắt vẫn còn trong `sr-only` hoặc `aria-label`.

Chỗ còn nhiều chữ, cần hình mới cắt được (dành cho lớp trò chơi):

1. **Chi tiết kỹ năng**: năm dòng "việc cần làm" (~45 từ). Khi có bản đồ đường mòn, chỉ mốc kế tiếp hiện việc cần làm; mốc khác hiện khi chạm.
2. **Khám phá**: tên bốn danh mục lặp hai lần (chip lọc và "Cây kỹ năng"); bản đồ vùng thay được cả hai.
3. **Trang chủ**: ba nhiệm vụ viết thành câu (~20 từ) → icon + số ("10 phút", "0/2").
4. **Hồ sơ**: nhãn "Kỹ năng / Huy hiệu hiếm / Thử thách" dưới ba con số → áo khoác huy hiệu tự nói.
5. **Cây kỹ năng**: chú giải ba trạng thái (6 từ) nên giữ cho tới khi kiểu khâu/phấn quen mắt.

### Sau khi có bản đồ, áo khoác và thẻ nhân vật

Đếm lại bằng cùng cách (chữ nhìn thấy, bỏ `sr-only`, 390px, giao diện sáng, tài khoản mẫu minhhoang, cả trang). Lưu ý các màn này cũng vừa nhận thêm khối của nhóm khác (nhịp tuần, tab Mẹo) nên con số không so thẳng 1–1 với bảng trên.

| Màn | Trước | Sau | Đã cắt gì |
|---|---|---|---|
| Bản đồ vùng Sinh tồn (mở một địa điểm) | 79 | 55 | chú giải ba trạng thái vào ⓘ (còn `sr-only`); "đã mở" → ghim + số; gợi ý khóa dưới từng nút bỏ (còn trong bảng dưới); "Chi tiết" → mũi tên |
| Bản đồ vùng Kỹ năng dị | (chưa đo) | 39 | như trên |
| Hồ sơ | 83 | 90 (có thêm nhịp tuần + ba tab của nhóm khác) | nhãn "Kỹ năng / Huy hiệu hiếm / Thử thách" → icon + số; chip danh mục → hoa la bàn; "Cây kỹ năng" → icon bản đồ; hành trình trên thẻ nhân vật chỉ icon + số |
| Khám phá | 110 | 113 (có thêm khối của nhóm khác) | tên bốn danh mục lần hai + "Cây kỹ năng" (11 từ) → "Bản đồ" + bốn mảnh vùng không chữ |

Chưa cắt: năm dòng "việc cần làm" ở chi tiết kỹ năng (e2e ghim cả năm dòng phải hiển thị; cần đổi test trước). Ba nhiệm vụ ở trang chủ đã được thay bằng thẻ nhịp tuần của nhóm khác.
