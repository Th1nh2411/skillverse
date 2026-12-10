# Bạn đồng hành: hợp đồng thay tranh

Mỗi loài là **một file** trong thư mục này (`tac-ke.tsx`, `cu-meo.tsx`, `soc.tsx`, `rua.tsx`, `chon.tsx`, `ech.tsx`), xuất một đối tượng `SpeciesArt` (kiểu ở `kit.tsx`) và được đăng ký trong `registry.ts`. Muốn đổi tranh của một loài (họa sĩ vẽ lại, ảnh AI) chỉ sửa đúng file của loài đó; `companion.tsx`, phụ kiện, màn chọn và mọi nơi hiển thị không phải đổi.

## Khung vẽ

- `viewBox="0 0 120 120"`, nhân vật nhìn thẳng, **trục giữa x = 60**, **chân chạm đất ở y = 108**.
- Chỉ vẽ **một lần ở cỡ trưởng thành (bậc 5)**. Bậc 1–4 suy ra tự động:
  - cả hình co quanh điểm chạm đất (60, 108): `FIGURE_SCALE = 0.6 / 0.7 / 0.8 / 0.9 / 1`;
  - riêng đầu phóng quanh điểm cổ `anchors.neck`: `HEAD_SCALE = 1.3 / 1.2 / 1.12 / 1.05 / 1` (con non đầu to);
  - chi tiết bật dần theo `stage` trong file loài (đuôi dài ra, đốm, khoang, mào, chỏm tai…).
- Ba lớp, vẽ theo thứ tự: `Back` (đuôi, mai: sau thân) → `Body` (thân, tay, chân) → phụ kiện dưới (túi, la bàn, khăn) → `Head` (đầu, mặt) → phụ kiện trên (băng trán, mũ).
- `Back` và `Body` ở "không gian thân"; `Head` ở "không gian đầu" (được phóng quanh cổ). Tọa độ trong cả ba đều là tọa độ cỡ trưởng thành.

## Tâm trạng

Chỉ có `idle`, `celebrating`, `resting`; **không bao giờ thêm tâm trạng buồn / đói / giận** (D101). Mỗi lớp nhận `{ stage, mood }`:

- `idle`: mắt mở có đốm sáng (chớp bằng CSS), cười mỉm, tay buông.
- `celebrating`: mắt cong lên, miệng há cười, tay giơ; `companion.tsx` tự thêm ba tia sáng và ba nhịp nhún.
- `resting`: mắt nhắm cong xuống, tay khép; `companion.tsx` tự thêm hai nét "z".

Dùng sẵn `Eyes`, `Mouth`, `Arms`, `Blush`, `Feet`, `Tube` trong `kit.tsx` để sáu loài cùng một kiểu mặt.

## Điểm neo phụ kiện (`anchors`, tọa độ cỡ trưởng thành)

| Neo | Ở đâu | Không gian | Phụ kiện |
|---|---|---|---|
| `crown {x, y, w}` | đỉnh đầu, `w` = nửa bề ngang đỉnh | đầu | `mu_ao_thuat` (mũ) |
| `brow {x, y, w}` | trán, `w` = nửa bề ngang đầu tại đó | đầu | `bang_tran` (băng trán) |
| `neck {x, y, w}` | cổ; cũng là tâm phóng của đầu | thân | `khan_sang_lap` (khăn), dây la bàn |
| `chest {x, y}` | giữa ngực | thân | `la_ban` |
| `hip {x, y}` | hông bên phải | thân | `tui_kim_chi` |

`head {cx, cy, r}` là khung đầu, dùng để cắt chân dung nhỏ (`CompanionAvatar`) và đặt tia sáng / nét "z".

## Màu

Bạn đồng hành là **vật thể** (như miếng huy hiệu): giữ màu ở cả giao diện sáng và tối, không đổi theo `currentColor`.

| Biến | Nghĩa | Giá trị |
|---|---|---|
| `--cmp-ink` | nét (2 đơn vị, đầu và góc tròn) | `#1c241e` |
| `--cmp-paper` | bụng, mõm, tròng mắt, đốm sáng | sáng `#fbf9f3`, tối `#ebe5d2` |
| `tint` của loài | MỘT màu riêng | khai báo trong file loài |
| `--cmp-fur` (`FUR`) | thân = 36% `tint` pha giấy | suy ra |
| `--cmp-shade` (`SHADE`) | mảng đậm, đốm, má = 76% `tint` pha giấy | suy ra |
| `--cmp-pop` (`POP`) | CHỈ cho phụ kiện | `#2a9d8a` |

Mỗi loài chỉ có mực + giấy + một màu. Không dùng mật ong (`honey`): màu đó dành cho huy hiệu đã khâu và nút chính.

## Thay bằng ảnh (họa sĩ / AI)

Không cần vẽ lại bằng SVG. Trong file loài, thêm:

```ts
raster: (stage, mood) => `/companions/tac_ke-${stage}-${mood}.webp`,
// tùy chọn, khi ảnh từng bậc không theo đúng phép co ở trên (tọa độ viewBox thật, `w` cũng là số thật):
rasterAnchors: { 1: { crown: {...}, brow: {...}, neck: {...}, chest: {...}, hip: {...} }, ... },
```

- Ảnh vuông, nền trong suốt, vẽ trong đúng khung 120×120 (xuất 360×360 hoặc 480×480), chân ở y = 108, trục giữa x = 60.
- 5 bậc × 3 tâm trạng = 15 ảnh mỗi loài (`raster` trả `null` cho tổ hợp chưa có thì quay về tranh SVG).
- Có `raster` thì `Back` / `Body` / `Head` không được dùng; phụ kiện vẫn vẽ đè theo `anchors` (đã co theo bậc) hoặc `rasterAnchors`. Nếu ảnh đã vẽ sẵn phụ kiện thì đừng dùng cách này cho loài đó.
- Giữ `head` đúng để chân dung nhỏ cắt trúng mặt.

## Thêm loài mới

Loài phải có trong `COMPANION_SPECIES` (packages/validation) và CHECK của bảng `companions` trước; sau đó thêm một file ở đây và một dòng trong `registry.ts`.

## Xem nhanh

`/dev/game` (chỉ dev): 6 loài × 5 bậc, ba tâm trạng, đủ phụ kiện, chân dung nhỏ, màn chọn, áo khoác trống.
