"use client";
import { Bookmark, Lightbulb, Sprout } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { UserTipList } from "@/components/tips/tip-list";
import { SavedList } from "./saved-list";

const TABS = [
  { key: "skills", label: "Kỹ năng", Icon: Sprout },
  { key: "tips", label: "Mẹo", Icon: Lightbulb },
  { key: "saved", label: "Đã lưu", Icon: Bookmark },
] as const;
type Key = (typeof TABS)[number]["key"];

/** Hồ sơ của tôi: "Kỹ năng" | "Mẹo" | "Đã lưu". Tab lưu trên URL (?tab=tips, ?tab=saved) để mở lại đúng chỗ. */
export function ProfileTabs({ skills, initial, handle }: { skills: ReactNode; initial: Key; handle: string }) {
  const [tab, setTab] = useState<Key>(initial);
  const id = useId();
  return (
    <div className="flex flex-col pt-5">
      <div role="tablist" aria-label="Nội dung hồ sơ" className="mx-5 grid grid-cols-3 border-b border-border">
        {TABS.map(({ key, label, Icon }) => {
          const on = tab === key;
          return (
            <button
              key={key}
              role="tab"
              type="button"
              id={`${id}-${key}`}
              aria-selected={on}
              aria-controls={`${id}-panel`}
              onClick={() => {
                setTab(key);
                const u = new URL(window.location.href);
                if (key === "skills") u.searchParams.delete("tab");
                else u.searchParams.set("tab", key);
                if (key !== "saved") u.searchParams.delete("skill");
                window.history.replaceState(null, "", u);
              }}
              className={`-mb-px inline-flex min-h-12 items-center justify-center gap-1.5 border-b-2 text-body font-semibold transition-colors ${
                on ? "border-accent text-text" : "border-transparent text-muted hover:text-text"
              }`}
            >
              <Icon size={17} aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className="pt-1">
        {tab === "skills" ? skills : tab === "tips" ? <UserTipList handle={handle} own /> : <SavedList />}
      </div>
    </div>
  );
}
