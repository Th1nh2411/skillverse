-- D80: analytics tự lưu (first-party, không dịch vụ ngoài). anon_id do client sinh ngẫu nhiên;
-- props nhỏ, KHÔNG chứa dữ liệu cá nhân (validation lọc). Chỉ INSERT.
CREATE TABLE events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  anon_id    text NOT NULL,
  user_id    uuid REFERENCES users(id),
  name       text NOT NULL,
  props      jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_events_name_created ON events (name, created_at);
CREATE INDEX idx_events_user ON events (user_id);
CREATE INDEX idx_events_anon ON events (anon_id);

-- Bộ đếm giới hạn tần suất theo cửa sổ cố định (analytics, mã email, One Tap). Cron dọn hàng cũ.
CREATE TABLE rate_limits (
  key          text NOT NULL,
  window_start timestamptz NOT NULL,
  count        integer NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);
CREATE INDEX idx_rate_limits_window ON rate_limits (window_start);

INSERT INTO app_config (key, value) VALUES
  ('rate_limits', '{"analytics_per_minute": 60, "email_send_per_hour": 5, "email_code_verify_per_10min": 10, "one_tap_per_10min": 20}')
ON CONFLICT (key) DO NOTHING;

-- Định nghĩa chỉ số: "kích hoạt" = tick hoặc nộp mốc đầu tiên trong activation_hours giờ sau khi đăng ký.
INSERT INTO app_config (key, value) VALUES
  ('metrics_rules', '{"activation_hours": 24}')
ON CONFLICT (key) DO NOTHING;
