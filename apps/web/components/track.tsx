"use client";
import { useEffect } from "react";
import { trackOnce, type AnalyticsEvent } from "@/lib/analytics";

/** Ghi một sự kiện phễu khi màn hình hiện ra (tối đa một lần mỗi phiên cho mỗi `scope`). */
export function TrackView({
  name,
  scope,
  props,
}: {
  name: AnalyticsEvent;
  scope?: string;
  props?: Record<string, string | number | boolean>;
}) {
  useEffect(() => {
    trackOnce(name, props, scope);
  }, [name, scope]);
  return null;
}
