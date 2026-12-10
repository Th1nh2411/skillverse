-- D89–D94 (Giai đoạn 3 — vòng quay lại): tùy chọn thông báo, hộp thư đi email (thông báo hoạt động gộp + bản tin tuần),
-- web push (đăng ký thiết bị + hộp thư đi). Nguồn sự kiện là bảng `notifications` (đã ghi trong transaction của
-- thao tác gốc); hai hộp thư đi chỉ ghi lại "đã / sẽ gửi gì cho ai" nên mọi bước đều chạy lại được an toàn.

-- D89: tùy chọn nhận thông báo. Không có hàng = mọi giá trị mặc định. quiet_hours null = dùng push_rules.quiet_hours;
-- dạng {"start_hour": 22, "end_hour": 7} theo giờ Việt Nam (start_hour = end_hour → không có giờ yên lặng).
CREATE TABLE notification_prefs (
  user_id        uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_activity boolean NOT NULL DEFAULT true,
  email_digest   boolean NOT NULL DEFAULT true,
  push_enabled   boolean NOT NULL DEFAULT true,
  quiet_hours    jsonb,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- D90: hộp thư đi email. Một hàng = một email cho một người. dedupe_key chặn gửi trùng
-- ('activity:<user>:<giờ>' / 'digest:<user>:<tuần ISO>'). status: pending → sent | failed | skipped.
CREATE TABLE email_outbox (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('activity', 'digest')),
  dedupe_key text NOT NULL UNIQUE,
  payload    jsonb NOT NULL DEFAULT '{}',
  status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  send_after timestamptz NOT NULL DEFAULT now(),
  sent_at    timestamptz,
  error      text,
  attempts   int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_email_outbox_pending ON email_outbox (send_after) WHERE status = 'pending';
CREATE INDEX idx_email_outbox_user_kind ON email_outbox (user_id, kind, created_at DESC);
CREATE INDEX idx_email_outbox_sent ON email_outbox (sent_at) WHERE status = 'sent';

-- D92: thiết bị nhận web push. endpoint là duy nhất; đăng ký lại trên cùng trình duyệt → chuyển về người đang đăng nhập.
CREATE TABLE push_subscriptions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint   text NOT NULL UNIQUE,
  p256dh     text NOT NULL,
  auth       text NOT NULL,
  ua         text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_ok_at timestamptz,
  failed_at  timestamptz
);
CREATE INDEX idx_push_subscriptions_user ON push_subscriptions (user_id);

-- D92: hộp thư đi push. payload = {title, body, url, tag}. notification_id (nếu có) để bỏ qua khi người nhận đã đọc
-- trong ứng dụng trước lúc gửi. status như email_outbox.
CREATE TABLE push_outbox (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dedupe_key      text NOT NULL UNIQUE,
  kind            text NOT NULL,
  tag             text NOT NULL,
  payload         jsonb NOT NULL,
  notification_id uuid,
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  send_after      timestamptz NOT NULL DEFAULT now(),
  sent_at         timestamptz,
  error           text,
  attempts        int NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_push_outbox_pending ON push_outbox (send_after) WHERE status = 'pending';
CREATE INDEX idx_push_outbox_user_sent ON push_outbox (user_id, sent_at) WHERE status = 'sent';

-- Quét thông báo mới theo thời gian (gom email hoạt động, xếp hàng push) mà không duyệt cả bảng.
CREATE INDEX idx_notifications_created ON notifications (created_at);

-- D90 / D91: mọi giới hạn và thời điểm của email.
INSERT INTO app_config (key, value) VALUES
  ('email_rules', '{
    "activity_kinds": ["proof_passed", "proof_failed", "proof_expired", "tip_saved", "tip_liked", "post_reaction", "post_comment", "proposal_comment"],
    "activity_min_hours": 24,
    "activity_delay_minutes": 15,
    "activity_lookback_hours": 72,
    "activity_max_items": 6,
    "skip_domains": ["demo.skillverse.local"],
    "send_batch": 30,
    "daily_cap": 90,
    "max_attempts": 5,
    "retry_minutes": 60,
    "retain_days": 90,
    "digest": {
      "enabled": true,
      "dow": 0,
      "hour": 19,
      "window_hours": 4,
      "batch": 200,
      "lookback_days": 7,
      "active_skip_hours": 48,
      "max_skills": 3,
      "tips_per_skill": 2,
      "expire_hours": 36
    }
  }')
ON CONFLICT (key) DO NOTHING;

-- D92: web push — loại thông báo được đẩy, giờ yên lặng mặc định (giờ Việt Nam), trần mỗi người mỗi ngày.
INSERT INTO app_config (key, value) VALUES
  ('push_rules', '{
    "kinds": ["proof_passed", "proof_failed", "proof_expired", "tip_saved", "tip_liked", "post_reaction", "post_comment", "proposal_comment", "message"],
    "quiet_hours": {"start_hour": 22, "end_hour": 7},
    "max_per_day": 6,
    "max_devices": 5,
    "send_batch": 50,
    "max_attempts": 3,
    "retry_minutes": 10,
    "scan_minutes": 180,
    "expire_hours": 24,
    "ttl_seconds": 86400,
    "test_per_hour": 5,
    "endpoint_hosts": ["fcm.googleapis.com", ".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"]
  }')
ON CONFLICT (key) DO NOTHING;
