-- D77: xác thực thân thiện hơn. 2 phiếu trùng nhau là chốt; 1 người duyệt "tin cậy" chấm đạt là đủ
-- (biên tập viên, hoặc uy tín ≥ trusted_min_reputation VÀ đã xác thực mốc cao nhất của kỹ năng);
-- bằng chứng chờ quá expire_days ngày → expired. Thang uy tín 0–100, khởi điểm 50, +1 mỗi phiếu khớp.
INSERT INTO app_config (key, value) VALUES
  ('review_rules', '{"required_agree": 2, "trusted_single": true, "trusted_min_reputation": 80, "expire_days": 7}')
ON CONFLICT (key) DO NOTHING;
