-- D78: nhóm tuổi (chỉ lưu nhóm, KHÔNG lưu năm sinh). NULL = chưa khai.
ALTER TABLE users ADD COLUMN age_band text CHECK (age_band IN ('u16', '16_17', '18p'));
ALTER TABLE users ADD COLUMN age_confirmed_at timestamptz;
