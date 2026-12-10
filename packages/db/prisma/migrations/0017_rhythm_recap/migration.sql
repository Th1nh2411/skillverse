-- D95–D99 (Giai đoạn 3 — vòng quay lại): nhịp tuần "Tuần này có luyện", ghi nhanh buổi luyện, nhắc nhẹ cuối tuần,
-- tổng kết tháng / năm + thẻ chia sẻ, dọn media của mẹo đã ẩn.

-- D95: ghi nhanh "hôm nay mình có luyện". Ghi chú RIÊNG TƯ (chỉ chủ nhân đọc được). Mỗi người mỗi kỹ năng mỗi ngày
-- (giờ Việt Nam) một dòng.
CREATE TABLE practice_logs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id),
  skill_id   uuid NOT NULL REFERENCES skills(id),
  note       text CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 140),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_practice_logs_user_created ON practice_logs (user_id, created_at DESC);
CREATE UNIQUE INDEX uq_practice_logs_user_skill_day
  ON practice_logs (user_id, skill_id, ((created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date));

-- D95: tuần (thứ Hai → Chủ nhật, giờ Việt Nam) có ít nhất một hành động "có luyện". Chỉ INSERT / tăng `actions`
-- trong CÙNG transaction với hành động; không bao giờ xóa, không có trạng thái "mất chuỗi".
CREATE TABLE weekly_activity (
  user_id         uuid NOT NULL REFERENCES users(id),
  iso_week_start  date NOT NULL,
  first_action_at timestamptz NOT NULL DEFAULT now(),
  actions         integer NOT NULL DEFAULT 1 CHECK (actions >= 1),
  PRIMARY KEY (user_id, iso_week_start)
);
CREATE INDEX idx_weekly_activity_week ON weekly_activity (iso_week_start);

-- Điền lại từ dữ liệu sẵn có để người dùng cũ có nhịp ngay: tự đánh dấu mốc, nộp bằng chứng, mốc được xác thực, đăng mẹo.
INSERT INTO weekly_activity (user_id, iso_week_start, first_action_at, actions)
SELECT a.user_id, date_trunc('week', a.at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, MIN(a.at), COUNT(*)
FROM (
  SELECT user_id, created_at AS at FROM milestone_checks
  UNION ALL
  SELECT user_id, created_at FROM proofs WHERE status <> 'disputed'
  UNION ALL
  SELECT user_id, decided_at FROM proofs WHERE status = 'passed' AND decided_at IS NOT NULL
  UNION ALL
  SELECT author_id, created_at FROM posts WHERE kind::text = 'tip'
) a
GROUP BY 1, 2
ON CONFLICT DO NOTHING;

-- D96: mỗi người tối đa MỘT lời nhắc nhịp tuần mỗi tuần (khóa chính chặn trùng kể cả khi cron chạy song song).
CREATE TABLE rhythm_nudges (
  user_id        uuid NOT NULL REFERENCES users(id),
  iso_week_start date NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, iso_week_start)
);

-- D97: tổng kết tháng (month 1..12) / năm (month = 0), lưu lại khi kỳ đã khép. `notified_at` = cron đã xử lý kỳ này
-- cho người dùng (đã gửi `recap_ready` nếu kỳ đó có hoạt động).
CREATE TABLE recaps (
  user_id     uuid NOT NULL REFERENCES users(id),
  year        integer NOT NULL CHECK (year BETWEEN 2020 AND 2200),
  month       integer NOT NULL CHECK (month BETWEEN 0 AND 12),
  data        jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz,
  PRIMARY KEY (user_id, year, month)
);

-- D97: mã chia sẻ thẻ tổng kết do người dùng CHỦ ĐỘNG tạo, thu hồi được. Mỗi kỳ một mã đang hiệu lực.
CREATE TABLE recap_shares (
  token      text PRIMARY KEY CHECK (char_length(token) BETWEEN 20 AND 64),
  user_id    uuid NOT NULL REFERENCES users(id),
  year       integer NOT NULL,
  month      integer NOT NULL CHECK (month BETWEEN 0 AND 12),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE UNIQUE INDEX uq_recap_shares_active ON recap_shares (user_id, year, month) WHERE revoked_at IS NULL;

-- D98: ảnh / clip của mẹo đã ẩn quá media_cleanup.retain_days ngày bị xóa khỏi kho; hàng DB giữ nguyên.
ALTER TABLE posts ADD COLUMN media_deleted_at timestamptz;
CREATE INDEX idx_posts_tip_media_cleanup ON posts (deleted_at)
  WHERE deleted_at IS NOT NULL AND media_key IS NOT NULL AND media_deleted_at IS NULL;

INSERT INTO app_config (key, value) VALUES
  -- rest_every_weeks: mỗi cửa sổ trượt ngần này tuần được tự động tha MỘT tuần không luyện ("tuần nghỉ").
  -- reminder_dow: thứ nhắc theo ISO (1 = thứ Hai … 6 = thứ Bảy, 7 hoặc 0 = Chủ nhật); reminder_hour: giờ Việt Nam;
  -- reminder_window_hours: cron trễ vẫn gửi bù trong ngần này giờ, quá thì thôi (không nhắc lúc khuya).
  -- min_weeks_for_reminder: chỉ nhắc người đang có nhịp ít nhất ngần này tuần. active_within_days: và còn hoạt động gần đây.
  ('weekly_rhythm', '{"rest_every_weeks": 4, "reminder_dow": 6, "reminder_hour": 18, "reminder_window_hours": 4, "min_weeks_for_reminder": 1, "active_within_days": 30, "nudge_batch": 500}'),
  -- notify_days: cron tạo thông báo `recap_ready` trong ngần này ngày đầu tháng (ngày 1, gửi bù tới ngày notify_days).
  ('recap', '{"notify_days": 3, "batch": 200}')
ON CONFLICT (key) DO NOTHING;
