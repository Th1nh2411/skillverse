"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { KeyRound, Smartphone, Tent, type LucideIcon } from "lucide-react";
import type { EditableFeature } from "@skillverse/validation";
import { QueryError, Skeleton } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useTRPC } from "@/lib/trpc";
import { errorText } from "@/lib/trpc-error";

const SWITCHES: { key: EditableFeature; label: string; hint: string; Icon: LucideIcon }[] = [
  { key: "groups", label: "Tổ đội", hint: "Nhóm 2–5 người cùng luyện một kỹ năng", Icon: Tent },
  { key: "phone_verification", label: "Xác minh số điện thoại", hint: "Bắt buộc trước lần đăng công khai đầu tiên", Icon: Smartphone },
];

/** Quản trị: bật / tắt cờ tính năng (D108) — `admin.setFeature`. Hai cờ đăng nhập chỉ xem (theo khóa môi trường của server). */
export function FeaturesAdmin() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const q = useQuery(trpc.app.features.queryOptions(undefined, { staleTime: 0 }));
  const set = useMutation(
    trpc.admin.setFeature.mutationOptions({
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: trpc.app.features.queryKey() });
        // Cờ được đọc ở layout gốc → làm mới để cả ứng dụng thấy giá trị mới.
        router.refresh();
      },
      onError: (e) => toast(errorText(e, "Chưa lưu được. Thử lại nhé."), "error"),
    }),
  );
  if (q.isPending) return <Skeleton className="h-40" />;
  if (q.error) return <QueryError onRetry={() => q.refetch()} />;
  const f = q.data;
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col rounded-card bg-surface px-4">
        {SWITCHES.map(({ key, label, hint, Icon }) => {
          const on = f[key];
          return (
            <li key={key} className="border-b border-border last:border-0">
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={label}
                data-feature={key}
                disabled={set.isPending}
                onClick={() => set.mutate({ key, value: !on })}
                className="flex min-h-16 w-full items-center gap-3 py-2 text-left"
              >
                <Icon size={20} className="shrink-0 text-muted" aria-hidden />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body font-semibold text-text">{label}</span>
                  <span className="text-meta text-muted">{hint}</span>
                </span>
                <span
                  aria-hidden
                  className={`relative h-6 w-10 shrink-0 rounded-full border transition-colors ${on ? "border-teal bg-teal" : "border-border-strong bg-surface-3"}`}
                >
                  <span className={`absolute top-0.5 size-[18px] rounded-full bg-surface transition-transform ${on ? "translate-x-[18px]" : "translate-x-0.5"}`} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <ul className="flex flex-col rounded-card border border-dashed border-border-strong/70 px-4">
        {(
          [
            ["zalo_login", "Đăng nhập Zalo"],
            ["facebook_login", "Đăng nhập Facebook"],
          ] as const
        ).map(([key, label]) => (
          <li key={key} data-feature={key} data-on={f[key]} className="flex min-h-12 items-center gap-3 border-b border-border last:border-0">
            <KeyRound size={18} className="shrink-0 text-muted" aria-hidden />
            <span className="flex-1 text-body font-semibold text-text">{label}</span>
            <span className={`text-meta font-semibold ${f[key] ? "text-teal" : "text-muted"}`}>{f[key] ? "Đang bật" : "Chưa có khóa"}</span>
          </li>
        ))}
      </ul>
      <p className="text-meta text-muted">Hai cách đăng nhập này tự bật khi server có đủ khóa môi trường.</p>
    </div>
  );
}
