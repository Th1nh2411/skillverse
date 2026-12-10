"use client";
import { createContext, useContext, type ReactNode } from "react";
import type { RouterOutputs } from "@skillverse/api";

/** Cờ tính năng hiệu lực (D108) — đọc MỘT lần ở layout gốc (`app.features`), mọi component dùng qua `useFeatures()`. */
export type Features = RouterOutputs["app"]["features"];

export const FEATURES_OFF: Features = { groups: false, phone_verification: false, zalo_login: false, facebook_login: false };

const Ctx = createContext<Features>(FEATURES_OFF);

export function FeaturesProvider({ value, children }: { value: Features; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Cờ tắt → không vẽ gì của tính năng đó. */
export function useFeatures(): Features {
  return useContext(Ctx);
}
