"use client";
import { BirthYearForm } from "@/components/gate";

/** Hỏi năm sinh TRƯỚC khi quay (tài khoản cũ chưa có nhóm tuổi): không để người dùng tải video xong mới bị chặn. */
export function AgeStep() {
  return (
    <div className="px-5 pt-4">
      <BirthYearForm submitLabel="Tiếp tục" onDone={() => undefined} />
    </div>
  );
}
