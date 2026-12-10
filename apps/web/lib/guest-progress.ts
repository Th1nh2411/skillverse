"use client";
import { useSyncExternalStore } from "react";

/**
 * Tiến độ của khách (chưa đăng nhập): lưu tạm trên máy bằng localStorage, khóa có phiên bản.
 * Mọi thao tác bọc try/catch (chế độ riêng tư, webview chặn lưu trữ) — hỏng thì giữ trong bộ nhớ của phiên.
 * Sau khi đăng nhập: `milestone.syncGuest` nhận các `skillLevelId` rồi xóa dữ liệu này.
 * Không chứa dữ liệu cá nhân: chỉ id mốc, slug kỹ năng và số thứ tự mốc.
 */
export const GUEST_KEY = "sv.guest.v1";

export type GuestTick = { id: string; slug: string; level: number };
export type GuestState = { v: 1; ticks: GuestTick[]; wallSeen: boolean };

const EMPTY: GuestState = { v: 1, ticks: [], wallSeen: false };

let memory: GuestState = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function parse(raw: string | null): GuestState {
  if (!raw) return EMPTY;
  try {
    const j = JSON.parse(raw) as Partial<GuestState> | null;
    if (!j || j.v !== 1 || !Array.isArray(j.ticks)) return EMPTY;
    const ticks = j.ticks
      .filter(
        (t): t is GuestTick =>
          !!t && typeof t.id === "string" && typeof t.slug === "string" && Number.isInteger(t.level) && t.level > 0,
      )
      .slice(0, 200);
    return { v: 1, ticks, wallSeen: j.wallSeen === true };
  } catch {
    return EMPTY;
  }
}

function load(): GuestState {
  if (loaded) return memory;
  loaded = true;
  try {
    memory = parse(window.localStorage.getItem(GUEST_KEY));
  } catch {
    memory = EMPTY;
  }
  return memory;
}

function commit(next: GuestState) {
  memory = next;
  loaded = true;
  try {
    if (next.ticks.length === 0 && !next.wallSeen) window.localStorage.removeItem(GUEST_KEY);
    else window.localStorage.setItem(GUEST_KEY, JSON.stringify(next));
  } catch {
    // Không lưu được: vẫn giữ trong bộ nhớ của phiên này.
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== GUEST_KEY) return;
    memory = parse(e.newValue);
    cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function readGuest(): GuestState {
  return typeof window === "undefined" ? EMPTY : load();
}

/** Đánh dấu một mốc. Trả `true` nếu đây là mốc đầu tiên của khách (để ăn mừng + mời giữ tiến độ). */
export function guestTick(t: GuestTick): boolean {
  const s = readGuest();
  if (s.ticks.some((x) => x.id === t.id)) return false;
  commit({ ...s, ticks: [...s.ticks, t] });
  return s.ticks.length === 0;
}

export function guestUntick(id: string) {
  const s = readGuest();
  commit({ ...s, ticks: s.ticks.filter((x) => x.id !== id) });
}

export function markWallSeen() {
  const s = readGuest();
  if (!s.wallSeen) commit({ ...s, wallSeen: true });
}

export function clearGuest() {
  commit(EMPTY);
}

/** Trạng thái khách hiện tại; phía server và lần vẽ đầu luôn rỗng (tránh lệch hydrate). */
export function useGuestState(): GuestState {
  return useSyncExternalStore(subscribe, readGuest, () => EMPTY);
}
