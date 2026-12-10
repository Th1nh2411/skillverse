-- D77: bằng chứng chờ quá lâu → expired (migration riêng: giá trị enum mới không dùng được trong cùng transaction tạo nó).
ALTER TYPE proof_status ADD VALUE IF NOT EXISTS 'expired';
