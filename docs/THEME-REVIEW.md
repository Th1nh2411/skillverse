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

Be Vietnam Pro cho nội dung, Bitter cho tiêu đề (đã kiểm dấu chồng). 5 cỡ nội dung + 3 cỡ tiêu đề, khai báo trong `@theme` kèm chiều cao dòng:

| Lớp | Cỡ / dòng | Dùng cho |
| --- | --- | --- |
| `text-caption` | 12 / 1,4 | nhãn nhỏ nhất (không còn 11px) |
| `text-meta` | 13 / 1,45 | số liệu, thời gian |
| `text-sm` | 14 / 1,5 | mô tả, nút vừa |
| `text-body` | 15 / 1,5 | nội dung |
| `text-lead` | 17 / 1,35 | tên mốc, tiêu đề khối |
| `text-title` | 22 / 1,25 | tiêu đề phụ (Bitter) |
| `text-display` | 28 / 1,2 | tiêu đề màn (Bitter) |
| `text-hero` | 32 / 1,18 | trang chào, đăng nhập |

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
