"use client";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { useTRPC } from "@/lib/trpc";
import { errorText } from "@/lib/trpc-error";
import { FoundingMark } from "./founding-mark";

/**
 * Quản trị: gắn / gỡ nhãn "Thành viên sáng lập" (D84) theo tên người dùng — `admin.setFounding({ handle, value })`.
 * Chỉ dành cho tài khoản THẬT của đội ngũ và những người dùng đầu tiên.
 */
export function FoundingAdmin() {
  const trpc = useTRPC();
  const id = useId();
  const [handle, setHandle] = useState("");
  const set = useMutation(trpc.admin.setFounding.mutationOptions());
  const clean = handle.trim().replace(/^@/, "").toLowerCase();
  const valid = /^[a-z0-9_]{3,30}$/.test(clean);
  return (
    <form className="flex flex-col gap-3 rounded-card bg-surface p-4" onSubmit={(e) => e.preventDefault()}>
      <label htmlFor={id} className="flex items-center gap-2 text-body font-bold">
        <FoundingMark size={18} />
        Thành viên sáng lập
      </label>
      <p className="-mt-1 text-meta text-muted">Chỉ gắn cho tài khoản thật của đội ngũ và những người dùng đầu tiên.</p>
      <input
        id={id}
        name="handle"
        type="text"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={handle}
        onChange={(e) => setHandle(e.target.value)}
        placeholder="Tên người dùng, ví dụ minhhoang…"
        className="min-h-11 w-full field px-3"
      />
      <div className="grid grid-cols-2 gap-2.5">
        <Button size="md" variant="secondary" disabled={!valid || set.isPending} onClick={() => set.mutate({ handle: clean, value: false })}>
          Gỡ nhãn
        </Button>
        <Button size="md" disabled={!valid || set.isPending} onClick={() => set.mutate({ handle: clean, value: true })}>
          Gắn nhãn
        </Button>
      </div>
      {set.error ? (
        <p role="alert" className="text-meta text-danger">
          {errorText(set.error, "Chưa lưu được. Kiểm tra lại tên người dùng.")}
        </p>
      ) : set.data ? (
        <p role="status" className="flex items-center gap-1.5 text-meta font-semibold text-text">
          @{set.data.handle}
          {set.data.isFounding ? (
            <>
              <FoundingMark size={15} /> đã có nhãn
            </>
          ) : (
            "đã gỡ nhãn"
          )}
        </p>
      ) : null}
    </form>
  );
}
