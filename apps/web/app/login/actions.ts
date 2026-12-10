"use server";
import { signIn } from "@/auth";
import { safeNext } from "@/lib/safe-next";

/** Đăng nhập Google rồi quay về `next` (đường dẫn nội bộ đã lọc). */
export async function signInGoogle(formData: FormData) {
  await signIn("google", { redirectTo: safeNext(formData.get("next")) });
}

/** Đăng nhập Facebook / Zalo (D113) rồi quay về `next` đã lọc. Chỉ gọi được khi server có khóa của nhà cung cấp đó. */
export async function signInFacebook(formData: FormData) {
  await signIn("facebook", { redirectTo: safeNext(formData.get("next")) });
}
export async function signInZalo(formData: FormData) {
  await signIn("zalo", { redirectTo: safeNext(formData.get("next")) });
}

/** Gửi email chứa mã 6 số + link đăng nhập. Email không bao giờ nằm trên URL của ứng dụng. */
export async function signInEmail(formData: FormData) {
  await signIn("nodemailer", {
    email: String(formData.get("email") ?? ""),
    redirectTo: safeNext(formData.get("next")),
  });
}
