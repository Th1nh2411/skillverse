-- D83–D88 (Giai đoạn 2): danh sách "Đang học kỹ năng này", thành viên sáng lập, duyệt kiểu "cổ vũ + xác nhận",
-- quy tắc ngay tại chỗ đăng, giới hạn tần suất đọc công khai, dọn video bằng chứng cũ.

-- D83: người dùng tự chọn có xuất hiện trong danh sách "Đang học kỹ năng này" hay không (mặc định có).
ALTER TABLE users ADD COLUMN show_in_learners boolean NOT NULL DEFAULT true;
-- D84: nhãn "Thành viên sáng lập" cho tài khoản THẬT của đội ngũ / người dùng đầu tiên (không có tài khoản giả).
ALTER TABLE users ADD COLUMN is_founding boolean NOT NULL DEFAULT false;
-- D86: thời điểm người dùng đã đọc bộ quy tắc cộng đồng (UI hiện đầy đủ một lần rồi thu gọn).
ALTER TABLE users ADD COLUMN rules_ack_at timestamptz;

-- Liệt kê người học theo kỹ năng (khóa chính của hai bảng bắt đầu bằng user_id).
CREATE INDEX idx_user_skills_skill ON user_skills (skill_id, level);
CREATE INDEX idx_skill_follows_skill ON skill_follows (skill_id);

-- D85: phản hồi có cấu trúc của người duyệt — "một điểm tốt" và "một mẹo". Phiếu "chưa đạt" phải có mẹo hoặc nhận xét.
ALTER TABLE reviews
  ADD COLUMN praise text CHECK (praise IS NULL OR char_length(praise) BETWEEN 1 AND 200),
  ADD COLUMN tip    text CHECK (tip IS NULL OR char_length(tip) BETWEEN 1 AND 200);

-- D88: video của bằng chứng hết hạn / chưa đạt / bị gỡ được xóa khỏi kho sau retain_days ngày; hàng DB giữ nguyên.
ALTER TABLE proofs ADD COLUMN media_deleted_at timestamptz;
CREATE INDEX idx_proofs_media_cleanup ON proofs (decided_at)
  WHERE media_deleted_at IS NULL AND status IN ('expired', 'failed', 'removed');

INSERT INTO app_config (key, value) VALUES
  ('media_cleanup', '{"retain_days": 30, "batch": 100}')
ON CONFLICT (key) DO NOTHING;

-- D85: gợi ý phản hồi một chạm cho người duyệt.
INSERT INTO app_config (key, value) VALUES
  ('review_presets', '{
    "praise": ["Tay rất chắc", "Quay rõ, dễ xem", "Động tác gọn gàng", "Thấy rõ bạn đã luyện nhiều", "Làm rất an toàn", "Tiến bộ thấy rõ"],
    "tip": ["Quay gần hơn một chút", "Thử chậm lại ở bước cuối", "Quay liền một mạch, đừng cắt", "Cho thấy rõ kết quả cuối cùng", "Chọn chỗ sáng hơn để dễ xem", "Thử lại thêm vài lần rồi quay nhé"]
  }')
ON CONFLICT (key) DO NOTHING;

-- D86: 3–5 dòng quy tắc ngắn, thân thiện, hiện ngay tại ô bình luận / màn tải video / phiếu duyệt / mẹo / tin nhắn.
INSERT INTO app_config (key, value) VALUES
  ('community_rules', '{
    "comment": ["Khen cụ thể, góp ý nhẹ nhàng", "Ai cũng từng vụng về lúc mới tập", "Không chê bai ngoại hình, giọng nói, hoàn cảnh", "Thấy điều không ổn: bấm Báo cáo, đừng cãi nhau"],
    "video": ["Quay liên tục, thấy rõ bạn đang làm", "Kỹ năng có rủi ro: cho thấy đồ bảo hộ", "Không quay người khác khi họ chưa đồng ý", "Chỉ đăng video do chính bạn thực hiện", "Không để lộ địa chỉ nhà, trường, biển số xe"],
    "review": ["Bắt đầu bằng một điểm tốt", "Chấm theo tiêu chí, không theo cảm tính", "Chưa đạt thì kèm một mẹo để bạn ấy thử lại", "Nghi gian lận: bấm Báo cáo thay vì chấm trượt"],
    "tip": ["Chia sẻ điều bạn đã tự thử", "Viết ngắn, từng bước rõ ràng", "Việc có rủi ro: ghi rõ cách làm an toàn", "Không quảng cáo, không chép bài của người khác"],
    "message": ["Chào hỏi lịch sự, nói rõ bạn muốn trao đổi gì", "Không xin số điện thoại, địa chỉ, tài khoản mạng khác", "Không gửi nội dung khiến người khác khó chịu", "Bị làm phiền: bấm Báo cáo, chúng mình xử lý ngay"]
  }')
ON CONFLICT (key) DO NOTHING;

-- D87: giới hạn đọc công khai theo IP. Bộ đếm chính nằm trong bộ nhớ từng instance (không ghi DB mỗi request);
-- chỉ khi một IP cạn hạn mức mới ghi một "gậy" vào rate_limits; đủ public_read_block_strikes gậy trong
-- public_read_block_minutes phút thì mọi instance chặn IP đó tới hết cửa sổ.
UPDATE app_config
SET value = value || '{"public_read_per_minute": 600, "public_read_block_strikes": 3, "public_read_block_minutes": 10}'::jsonb
WHERE key = 'rate_limits' AND NOT (value ? 'public_read_per_minute');
