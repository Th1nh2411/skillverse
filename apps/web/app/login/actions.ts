"use server";
import { signIn } from "@/auth";
import { safeNext } from "@/lib/safe-next";

/** Đăng nhập Google rồi quay về `next` (đường dẫn nội bộ đã lọc). */
export async function signInGoogle(formData: FormData) {
  await signIn("google", { redirectTo: safeNext(formData.get("next")) });
}

/** Gửi email chứa mã 6 số + link đăng nhập. Email không bao giờ nằm trên URL của ứng dụng. */
export async function signInEmail(formData: FormData) {
  await signIn("nodemailer", {
    email: String(formData.get("email") ?? ""),
    redirectTo: safeNext(formData.get("next")),
  });
}
