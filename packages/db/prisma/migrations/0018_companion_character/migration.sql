-- D101–D106 ("Sổ tay thám hiểm" — lớp trò chơi nhẹ): bạn đồng hành, thẻ nhân vật, áo khoác huy hiệu, bản đồ đường mòn.
-- Chỉ MỘT bảng mới. Mọi thứ "lớn lên" (giai đoạn, tâm trạng, phụ kiện, chỉ số, nghề) đều SUY RA từ mốc đã làm —
-- không lưu trạng thái đổi được, không xu / cửa hàng / năng lượng / đói / buồn.

-- D101: bạn đồng hành do người dùng chọn (đổi được). Danh sách loài khớp COMPANION_SPECIES trong packages/validation.
CREATE TABLE companions (
  user_id    uuid PRIMARY KEY REFERENCES users(id),
  species    text NOT NULL CHECK (species IN ('tac_ke', 'cu_meo', 'soc', 'rua', 'chon', 'ech')),
  name       text CHECK (name IS NULL OR char_length(name) BETWEEN 1 AND 20),
  chosen_at  timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO app_config (key, value) VALUES
  -- stage_thresholds: tổng số mốc đã làm (tự đánh dấu hoặc đã xác thực, mọi kỹ năng) để đạt giai đoạn 1..5.
  -- celebrate_hours: vừa xong mốc / đăng mẹo trong ngần này giờ → tâm trạng "celebrating".
  -- category_accessories: danh mục có ≥ 1 mốc ĐÃ XÁC THỰC → phụ kiện tương ứng. founding_accessory: thành viên sáng lập.
  ('companion_rules', '{
    "stage_thresholds": [0, 3, 8, 15, 25],
    "celebrate_hours": 24,
    "founding_accessory": "khan_sang_lap",
    "category_accessories": {
      "sinh-ton": "la_ban",
      "thu-cong": "tui_kim_chi",
      "ky-nang-di": "mu_ao_thuat",
      "the-chat": "bang_tran"
    }
  }'),
  -- Điểm một danh mục (0–100) = 100 × min(1, điểm thô / points_for_max) ^ exponent, điểm thô = self_weight × mốc mới
  -- tự đánh dấu + verified_weight × mốc đã xác thực. Cùng một thang cho mọi danh mục (không chia theo cỡ danh mục) để
  -- so được các chỉ số với nhau; thêm kỹ năng mới vào danh mục không làm đổi điểm của ai.
  -- Nghề: chưa có mốc nào → novice; ≥ broad_min_categories danh mục đạt broad_min_score → broad; danh mục thứ hai đạt
  -- pair_min_score và ≥ pair_ratio × điểm danh mục đầu → "<title danh mục đầu> <suffix danh mục thứ hai>"
  -- (pair_overrides["<slug đầu>+<slug thứ hai>"] để đặt tên riêng); còn lại → title của danh mục đầu.
  -- Hòa điểm: xét số mốc đã xác thực, rồi số mốc đã làm, rồi tie_order.
  ('character_rules', '{
    "self_weight": 1,
    "verified_weight": 2,
    "points_for_max": 60,
    "exponent": 0.6,
    "broad_min_categories": 3,
    "broad_min_score": 20,
    "pair_min_score": 20,
    "pair_ratio": 0.6,
    "tie_order": ["sinh-ton", "thu-cong", "ky-nang-di", "the-chat"],
    "novice": {"key": "linh_moi", "title": "Lính mới"},
    "broad": {"key": "da_tai", "title": "Người đa tài"},
    "fallback": {"key": "nha_tham_hiem", "title": "Nhà thám hiểm"},
    "categories": {
      "sinh-ton": {"key": "tho_rung", "title": "Thợ rừng", "suffix": "mê rừng"},
      "thu-cong": {"key": "nghe_nhan", "title": "Nghệ nhân", "suffix": "khéo tay"},
      "ky-nang-di": {"key": "lam_tro", "title": "Người lắm trò", "suffix": "lắm trò"},
      "the-chat": {"key": "ben_bi", "title": "Người bền bỉ", "suffix": "bền bỉ"}
    },
    "pair_overrides": {}
  }')
ON CONFLICT (key) DO NOTHING;
