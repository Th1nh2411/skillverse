import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "lg" | "md" | "sm";

/**
 * Nút dùng chung. Thứ bậc:
 * - primary: nhãn mật ong có mép dưới (`.btn-honey`) — MỖI MÀN MỘT NÚT. Khi tắt chuyển hẳn sang xám giấy (không mờ dần).
 * - secondary: giấy có viền rõ — hành động phụ đi kèm.
 * - ghost: chỉ chữ — lối thoát ("Để sau", "Xem thêm").
 * - danger: viền đỏ cam — thao tác không hoàn tác được.
 * Mọi nút lún nhẹ khi nhấn (`.pressable`), focus bàn phím dùng vòng hổ phách chung trong globals.css.
 */
const base =
  "pressable inline-flex select-none items-center justify-center gap-2 font-semibold leading-tight disabled:cursor-not-allowed aria-disabled:pointer-events-none";

const dim = "disabled:opacity-55 aria-disabled:opacity-55";

const variants: Record<Variant, string> = {
  primary: "btn-honey font-bold",
  secondary: `border border-btn-line bg-btn text-text hover:bg-btn-hover active:bg-btn-hover ${dim}`,
  ghost: `text-text hover:bg-surface-2 active:bg-surface-3 ${dim}`,
  danger: `border border-danger/60 bg-transparent text-danger hover:bg-danger-soft active:bg-danger-soft ${dim}`,
};

const sizes: Record<Size, string> = {
  lg: "min-h-[52px] px-5 text-body rounded-btn",
  md: "min-h-11 px-4 text-sm rounded-ctl",
  sm: "min-h-11 px-3 text-meta rounded-ctl",
};

export function buttonClass(variant: Variant = "primary", size: Size = "lg", extra = "") {
  return `${base} ${variants[variant]} ${sizes[size]} ${extra}`;
}

type CommonProps = { variant?: Variant; size?: Size; children: ReactNode; className?: string };

export function Button({
  variant = "primary",
  size = "lg",
  className = "",
  children,
  type = "button",
  ...rest
}: CommonProps & Omit<ComponentProps<"button">, "className" | "children">) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} {...rest}>
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "primary",
  size = "lg",
  className = "",
  children,
  ...rest
}: CommonProps & Omit<ComponentProps<typeof Link>, "className" | "children">) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {children}
    </Link>
  );
}
