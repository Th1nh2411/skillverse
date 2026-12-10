-- D82: "Mẹo nhanh" — bài viết kind = 'tip' gắn kỹ năng (và tùy chọn một mốc), có thẻ các bước và MỘT ảnh hoặc clip.
-- Giá trị enum mới không dùng được trong cùng transaction tạo nó → mọi ràng buộc bên dưới so sánh qua kind::text.
ALTER TYPE post_kind ADD VALUE IF NOT EXISTS 'tip';

ALTER TABLE posts
  ADD COLUMN skill_level_id uuid REFERENCES skill_levels(id),
  ADD COLUMN title          text,
  ADD COLUMN steps          jsonb,
  ADD COLUMN media_kind     text,
  ADD COLUMN media_key      text,
  ADD COLUMN poster_key     text,
  ADD COLUMN save_count     integer NOT NULL DEFAULT 0,
  ADD COLUMN edited_at      timestamptz;

ALTER TABLE posts
  ADD CONSTRAINT posts_title_len CHECK (title IS NULL OR char_length(title) BETWEEN 1 AND 80),
  ADD CONSTRAINT posts_tip_shape CHECK (
    kind::text <> 'tip'
    OR (skill_id IS NOT NULL AND title IS NOT NULL AND body IS NOT NULL AND char_length(body) <= 1000)
  ),
  ADD CONSTRAINT posts_steps_array CHECK (steps IS NULL OR (jsonb_typeof(steps) = 'array' AND jsonb_array_length(steps) <= 8)),
  -- Khóa object trong kho (R2): tips/img/…, tips/clip/…, tips/poster/… — poster chỉ đi kèm clip.
  ADD CONSTRAINT posts_media_shape CHECK (
    (media_kind IS NULL AND media_key IS NULL AND poster_key IS NULL)
    OR (media_kind IN ('image', 'clip') AND media_key IS NOT NULL AND (poster_key IS NULL OR media_kind = 'clip'))
  );

-- Liệt kê theo kỹ năng / theo mốc; một object chỉ gắn với một bài.
CREATE INDEX idx_posts_skill_kind_created ON posts (skill_id, kind, created_at DESC);
CREATE INDEX idx_posts_skill_level_created ON posts (skill_level_id, created_at DESC);
CREATE UNIQUE INDEX uq_posts_media_key ON posts (media_key);

-- save_count là cache của bảng saves (target_type = 'post'), cập nhật CÙNG transaction với saves.
CREATE INDEX idx_saves_target ON saves (target_type, target_id);
UPDATE posts p SET save_count = s.n
FROM (SELECT target_id, COUNT(*)::int AS n FROM saves WHERE target_type = 'post' GROUP BY target_id) s
WHERE s.target_id = p.id;

-- Giới hạn mẹo: ảnh ≤ max_image_mb, clip dùng chung media_limits; số mẹo / ngày, số URL upload / giờ cho mỗi người;
-- tác giả sửa được trong edit_window_hours giờ.
INSERT INTO app_config (key, value) VALUES
  ('tip_limits', '{"max_image_mb": 3, "image_types": ["image/jpeg", "image/png", "image/webp"], "max_per_day": 10, "presign_per_hour": 30, "edit_window_hours": 24}')
ON CONFLICT (key) DO NOTHING;

-- Xếp hạng "top": điểm = (save_weight·lưu + like_weight·cảm xúc + base) · 0.5^(tuổi tính theo ngày / half_life_days).
INSERT INTO app_config (key, value) VALUES
  ('tip_ranking', '{"save_weight": 3, "like_weight": 1, "base": 1, "half_life_days": 14}')
ON CONFLICT (key) DO NOTHING;
