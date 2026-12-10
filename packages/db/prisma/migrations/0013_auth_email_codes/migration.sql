-- D81: mã 6 số gửi cùng email magic link. Chỉ lưu HMAC của mã; mỗi email một mã còn hiệu lực.
CREATE TABLE auth_email_codes (
  email      text PRIMARY KEY,
  code_hash  text NOT NULL,
  expires    timestamptz NOT NULL,
  attempts   integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO app_config (key, value) VALUES
  ('email_code', '{"ttl_minutes": 10, "max_attempts": 5}')
ON CONFLICT (key) DO NOTHING;
