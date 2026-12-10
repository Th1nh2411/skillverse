-- D108–D115 (Giai đoạn 4 — chỉ bật khi đã có sức kéo): cờ tính năng, tổ đội 2–5 người theo kỹ năng, xác thực số điện
-- thoại ở lần đăng công khai đầu tiên, đăng nhập Zalo / Facebook (tài khoản không có email).
-- MỌI THỨ MẶC ĐỊNH TẮT: migration này không đổi hành vi nào cho tới khi biên tập viên bật cờ (admin.setFeature)
-- hoặc người vận hành đặt khóa AUTH_ZALO_* / AUTH_FACEBOOK_*.

-- ---------------------------------------------------------------------------
-- D114: tài khoản không có email (Zalo / Facebook không trả email đã xác minh → không lưu email của họ).
-- UNIQUE(email) giữ nguyên: Postgres cho phép nhiều dòng NULL.
-- ---------------------------------------------------------------------------
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;

-- ---------------------------------------------------------------------------
-- D111: số điện thoại đã xác thực. Không bao giờ lưu số dạng thô:
--   phone_e164_enc = AES-256-GCM (khóa dẫn xuất từ PHONE_ENC_KEY, dự phòng AUTH_SECRET) — chỉ để hiện bản che cho chính chủ;
--   phone_hash     = HMAC-SHA256 có khóa — để một số chỉ gắn với một tài khoản.
-- ---------------------------------------------------------------------------
ALTER TABLE users
  ADD COLUMN phone_e164_enc    text,
  ADD COLUMN phone_hash        text,
  ADD COLUMN phone_verified_at timestamptz;
ALTER TABLE users ADD CONSTRAINT users_phone_hash_key UNIQUE (phone_hash);

-- Một lượt xác thực đang chờ cho mỗi người (gửi lại mã = ghi đè). Chỉ lưu HMAC của mã.
CREATE TABLE phone_verifications (
  user_id        uuid PRIMARY KEY REFERENCES users(id),
  phone_hash     text NOT NULL,
  phone_e164_enc text NOT NULL,
  code_hash      text NOT NULL,
  expires_at     timestamptz NOT NULL,
  attempts       int NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_phone_verifications_expires ON phone_verifications (expires_at);

-- ---------------------------------------------------------------------------
-- D109: tổ đội — 2–5 người cùng một kỹ năng, nhắc nhau luyện. Không bảng xếp hạng, không trò chuyện nhóm.
-- ---------------------------------------------------------------------------
CREATE TABLE squads (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  skill_id    uuid NOT NULL REFERENCES skills(id),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 30),
  created_by  uuid NOT NULL REFERENCES users(id),
  -- Mã mời mờ (ngẫu nhiên, đổi được) — liên kết mời chỉ chứa mã này.
  invite_code text NOT NULL UNIQUE,
  max_members int NOT NULL DEFAULT 5 CHECK (max_members BETWEEN 2 AND 10),
  created_at  timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE INDEX idx_squads_skill ON squads (skill_id) WHERE archived_at IS NULL;

CREATE TABLE squad_members (
  squad_id  uuid NOT NULL REFERENCES squads(id),
  user_id   uuid NOT NULL REFERENCES users(id),
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at   timestamptz,
  role      text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  PRIMARY KEY (squad_id, user_id)
);
CREATE INDEX idx_squad_members_user ON squad_members (user_id) WHERE left_at IS NULL;

CREATE TABLE squad_cheers (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  squad_id   uuid NOT NULL REFERENCES squads(id),
  from_user  uuid NOT NULL REFERENCES users(id),
  to_user    uuid NOT NULL REFERENCES users(id),
  kind       text NOT NULL CHECK (kind IN ('cheer', 'nudge')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (from_user <> to_user)
);
CREATE INDEX idx_squad_cheers_pair ON squad_cheers (from_user, to_user, created_at DESC);
CREATE INDEX idx_squad_cheers_squad ON squad_cheers (squad_id, created_at DESC);

-- Dấu "tuần này cả tổ đã luyện" — để cron chỉ báo một lần cho mỗi tổ mỗi tuần.
CREATE TABLE squad_weeks (
  squad_id       uuid NOT NULL REFERENCES squads(id),
  iso_week_start date NOT NULL,
  completed_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (squad_id, iso_week_start)
);

INSERT INTO app_config (key, value) VALUES
  -- D108: cờ tính năng do biên tập viên bật / tắt. Đăng nhập Zalo / Facebook KHÔNG nằm ở đây: tự bật khi có khóa env.
  ('features', '{"groups": false, "phone_verification": false}'),
  -- max_members: sức chứa của tổ mới (ghi vào squads.max_members lúc tạo). min_members: từ ngần này người mới tính
  -- mục tiêu tuần chung. max_squads_per_user: số tổ một người tham gia cùng lúc. *_per_member_per_day: số lần một
  -- người cổ vũ / nhắc MỘT đồng đội mỗi ngày (giờ Việt Nam). activity_days / activity_limit: hoạt động gần đây của tổ.
  ('squad_rules', '{
    "max_members": 5,
    "min_members": 2,
    "max_squads_per_user": 3,
    "nudge_per_member_per_day": 1,
    "cheer_per_member_per_day": 3,
    "activity_days": 14,
    "activity_limit": 30
  }'),
  -- Mã 6 số: hạn code_ttl_minutes, sai quá max_attempts lần thì phải xin mã mới, xin lại sau resend_seconds giây.
  -- Trần gửi mã theo người / theo số / theo IP để không ai dùng SkillVerse làm máy bắn SMS (mỗi SMS tốn tiền thật).
  ('phone_rules', '{
    "code_ttl_minutes": 5,
    "max_attempts": 5,
    "resend_seconds": 60,
    "start_per_user_per_hour": 3,
    "start_per_user_per_day": 6,
    "start_per_phone_per_day": 4,
    "start_per_ip_per_hour": 10,
    "verify_per_user_per_10min": 15
  }')
ON CONFLICT (key) DO NOTHING;
