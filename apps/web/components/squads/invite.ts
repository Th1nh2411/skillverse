import { track } from "@/lib/analytics";

/** Đường dẫn mời: CHỈ chứa mã mời mờ (D109) — không tên tổ, không tên người. */
export const invitePath = (code: string) => `/squads/join/${code}`;

/** Chia sẻ lời mời: Web Share nếu có, không thì sao chép. Trả "shared" | "copied" | "cancelled" | "failed". */
export async function shareInvite(code: string): Promise<"shared" | "copied" | "cancelled" | "failed"> {
  const url = new URL(invitePath(code), window.location.origin).toString();
  track("share", { via: typeof navigator.share === "function" ? "native" : "copy", target: "squad_invite" });
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title: "Vào tổ đội trên SkillVerse", url });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return window.prompt("Sao chép link mời", url) === null ? "cancelled" : "failed";
  }
}
