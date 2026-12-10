# Thử trên máy thật: liên kết SkillVerse mở trong ứng dụng khác

Mục đích: biết chính xác chỗ nào gãy khi người dùng bấm một liên kết SkillVerse bên trong Zalo, Messenger, Facebook, TikTok, Instagram. Đây là kênh chia sẻ chính, và trình duyệt nhúng của các ứng dụng này thường chặn đăng nhập Google, máy quay và cài đặt lên màn hình chính.

## Chuẩn bị

1. Bản đã triển khai (HTTPS). Máy quay và cài đặt không chạy trên HTTP.
2. Hai liên kết để gửi cho chính mình trong từng ứng dụng:
   - Trang kỹ năng: `https://<tên miền>/skills/nhom-lua`
   - Trang chia sẻ thành tích: `https://<tên miền>/share/<mã bằng chứng>` (lấy từ nút "Chia sẻ thành tích")
3. Một tài khoản Google và một địa chỉ email nhận được thư.
4. Mỗi lần thử: đăng xuất SkillVerse trong trình duyệt hệ thống trước, để thấy đúng luồng của người mới.

Cách ghi: `Đ` = đạt, `H` = hỏng (ghi ngắn hiện tượng vào cột Ghi chú), `-` = không áp dụng.

## Các bước thử (làm lần lượt trong mỗi ứng dụng)

| Mã | Việc | Kỳ vọng |
| --- | --- | --- |
| B1 | Bấm liên kết trang kỹ năng trong cuộc trò chuyện / bài đăng | Trang mở ngay, không bị đưa về màn đăng nhập. Thấy 5 mốc, việc cần làm và cách làm |
| B2 | Đi lại: Trang chủ, Khám phá, cây kỹ năng, một hồ sơ công khai | Xem được hết khi chưa đăng nhập. Thanh dưới có "Đăng nhập" |
| B3 | Bấm "Xong rồi" ở mốc đầu tiên, xác nhận | Có màn ăn mừng "Mốc đầu tiên!", rồi sheet "Giữ tiến độ của bạn" có nút "Để sau". Sau khi đóng vẫn thấy "Chưa lưu tiến độ" |
| B4 | Bấm "Lưu" hoặc "Nhờ xác nhận" khi chưa đăng nhập | Mở cùng sheet, có dòng giải thích đúng việc vừa bấm |
| B5 | Trong sheet hoặc màn Đăng nhập: thấy dải "Mở bằng trình duyệt" | Dải chỉ hiện trong ứng dụng nhúng, không hiện ở Safari / Chrome |
| B6 | Bấm "Mở bằng trình duyệt" | Android: nhảy sang Chrome đúng trang đó. iPhone: nhảy sang Safari, hoặc hiện hướng dẫn 2 bước (••• rồi "Mở bằng Safari") kèm nút "Sao chép link" |
| B7 | Đăng nhập bằng Google One Tap (trong trình duyệt hệ thống) | Hộp chọn tài khoản hiện ở mép màn hình, bấm là vào |
| B8 | Đăng nhập bằng nút "Tiếp tục với Google" ngay trong ứng dụng nhúng | Ghi lại có vào được không (Google thường chặn: lỗi 403 disallowed_useragent) |
| B9 | Đăng nhập bằng email: nhập email, nhận thư, gõ mã 6 số | Ô mã tự nhảy, dán được cả 6 số, bàn phím số. Vào được mà không phải rời ứng dụng |
| B10 | Đăng nhập bằng email: bấm link trong thư | Ghi lại link mở ở đâu (ứng dụng thư, trình duyệt hệ thống) và có vào đúng tài khoản không |
| B11 | Sau khi đăng nhập: chọn năm sinh, chọn kỹ năng | Mốc đã đánh dấu lúc là khách vẫn còn (thông báo "Đã giữ N mốc của bạn"), không còn "Chưa lưu tiến độ" |
| B12 | "Nhờ xác nhận" → quay video bằng máy quay trong trang | Xin quyền máy quay và micro, quay được, xem lại được |
| B13 | Chọn video có sẵn từ thư viện thay vì quay | Chọn được tệp, hiện xem trước |
| B14 | Gửi video (tải lên) | Thanh tiến độ chạy tới hết, sang màn "Chờ duyệt" |
| B15 | Cài lên màn hình chính | Android Chrome: Cài đặt → "Cài lên màn hình chính". iPhone Safari: Chia sẻ → "Thêm vào MH chính". Trong ứng dụng nhúng: thấy dải "Mở bằng trình duyệt" thay cho nút cài |
| B16 | Bấm liên kết trang chia sẻ thành tích | Thấy thẻ thành tích và nút "Bắt đầu kỹ năng này"; bấm vào tới trang kỹ năng |
| B17 | Xem trước liên kết ngay trong cuộc trò chuyện | Có ảnh thẻ, tiêu đề và mô tả tiếng Việt đúng dấu |

## Bảng kết quả: iPhone

Ghi phiên bản iOS và phiên bản từng ứng dụng ở dòng cuối.

| Bước | Zalo | Messenger | Facebook | TikTok | Instagram | Safari (đối chứng) | Ghi chú |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B1 Mở liên kết kỹ năng |  |  |  |  |  |  |  |
| B2 Xem không cần đăng nhập |  |  |  |  |  |  |  |
| B3 Đánh dấu mốc đầu, ăn mừng, sheet |  |  |  |  |  |  |  |
| B4 Lưu / Nhờ xác nhận mở sheet |  |  |  |  |  |  |  |
| B5 Thấy dải "Mở bằng trình duyệt" |  |  |  |  |  | - |  |
| B6 "Mở bằng trình duyệt" sang Safari |  |  |  |  |  | - |  |
| B7 Google One Tap | - | - | - | - | - |  |  |
| B8 Nút Google trong ứng dụng nhúng |  |  |  |  |  | - |  |
| B9 Email + mã 6 số |  |  |  |  |  |  |  |
| B10 Email + link trong thư |  |  |  |  |  |  |  |
| B11 Giữ được mốc của khách |  |  |  |  |  |  |  |
| B12 Quay video trong trang |  |  |  |  |  |  |  |
| B13 Chọn video từ thư viện |  |  |  |  |  |  |  |
| B14 Tải video lên |  |  |  |  |  |  |  |
| B15 Cài lên màn hình chính |  |  |  |  |  |  |  |
| B16 Trang chia sẻ → "Bắt đầu kỹ năng này" |  |  |  |  |  |  |  |
| B17 Xem trước liên kết |  |  |  |  |  | - |  |
| Phiên bản (iOS / ứng dụng) |  |  |  |  |  |  |  |

## Bảng kết quả: Android

Ghi hãng máy, phiên bản Android và phiên bản từng ứng dụng ở dòng cuối.

| Bước | Zalo | Messenger | Facebook | TikTok | Instagram | Chrome (đối chứng) | Ghi chú |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B1 Mở liên kết kỹ năng |  |  |  |  |  |  |  |
| B2 Xem không cần đăng nhập |  |  |  |  |  |  |  |
| B3 Đánh dấu mốc đầu, ăn mừng, sheet |  |  |  |  |  |  |  |
| B4 Lưu / Nhờ xác nhận mở sheet |  |  |  |  |  |  |  |
| B5 Thấy dải "Mở bằng trình duyệt" |  |  |  |  |  | - |  |
| B6 "Mở bằng trình duyệt" sang Chrome |  |  |  |  |  | - |  |
| B7 Google One Tap | - | - | - | - | - |  |  |
| B8 Nút Google trong ứng dụng nhúng |  |  |  |  |  | - |  |
| B9 Email + mã 6 số |  |  |  |  |  |  |  |
| B10 Email + link trong thư |  |  |  |  |  |  |  |
| B11 Giữ được mốc của khách |  |  |  |  |  |  |  |
| B12 Quay video trong trang |  |  |  |  |  |  |  |
| B13 Chọn video từ thư viện |  |  |  |  |  |  |  |
| B14 Tải video lên |  |  |  |  |  |  |  |
| B15 Cài lên màn hình chính |  |  |  |  |  |  |  |
| B16 Trang chia sẻ → "Bắt đầu kỹ năng này" |  |  |  |  |  |  |  |
| B17 Xem trước liên kết |  |  |  |  |  | - |  |
| Phiên bản (máy / Android / ứng dụng) |  |  |  |  |  |  |  |

## Khi một ô hỏng, ghi thêm

- Chuỗi User-Agent của ứng dụng đó (mở `https://<tên miền>/home`, dán `javascript:alert(navigator.userAgent)` hoặc dùng trang kiểm tra UA bất kỳ). Nếu dải "Mở bằng trình duyệt" không hiện ở B5, gần như chắc chắn UA chưa nằm trong `apps/web/lib/inapp-browser.ts`.
- Ảnh chụp màn hình lúc hỏng và thông báo lỗi nguyên văn.
- Với B6 trên iPhone: sau khi bấm, có nhảy sang Safari không, hay hiện hướng dẫn 2 bước. Cả hai đều tính đạt; chỉ hỏng khi không có gì xảy ra.
- Với B10: cookie đăng nhập không đi theo từ trình duyệt hệ thống về ứng dụng nhúng. Nếu link mở ở Safari / Chrome thì người dùng đăng nhập ở đó, không phải trong Zalo. Ghi lại để quyết định nên nhấn mạnh mã 6 số hay link.

## Điều đã biết trước (để đối chiếu)

- Android: `intent://` thoát được khỏi Facebook, Messenger, Instagram. Zalo và TikTok chưa có tài liệu, cần kết quả từ bảng trên.
- iPhone: không có cách chính thức để thoát. `x-safari-https://` chạy ở một số ứng dụng trên iOS mới; không chạy thì ứng dụng hiện hướng dẫn tay.
- Số liệu sau khi thử: tab "Số liệu" trong trang Quản trị có các dòng "Phát hiện trình duyệt nhúng" và "Bấm mở bằng trình duyệt" theo tuần.
