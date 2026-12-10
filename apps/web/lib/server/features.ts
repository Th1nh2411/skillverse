import { cache } from "react";
import type { RouterOutputs } from "@skillverse/api";
import { getServerCaller } from "./trpc";

type Features = RouterOutputs["app"]["features"];

/** Cờ tính năng (D108), cache theo request. Lỗi đọc → coi như tắt hết (mặc định an toàn). */
export const getFeatures = cache(async (): Promise<Features> => {
  try {
    return await (await getServerCaller()).app.features();
  } catch {
    return { groups: false, phone_verification: false, zalo_login: false, facebook_login: false };
  }
});
