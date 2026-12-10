import type { RouterOutputs } from "@skillverse/api";

export type WeeklyGoal = RouterOutputs["squad"]["mine"]["items"][number]["weeklyGoal"];

/** Câu đầy đủ cho trình đọc màn hình (hình không có chữ). */
export function goalLabel(g: WeeklyGoal): string {
  if (!g.active) return "Chưa có mục tiêu chung: mời thêm một người bạn";
  if (g.complete) return `Cả tổ đã luyện tuần này (${g.total}/${g.total})`;
  return `${g.practiced}/${g.total} người đã luyện tuần này`;
}

const INK = "currentColor";
const AMBER = "var(--color-honey)";
const TEAL = "var(--color-teal)";

/**
 * Mục tiêu tuần chung (D109) vẽ thành lửa trại: mỗi thành viên là một hòn đá quanh bếp, ai đã luyện thì đá sáng lên;
 * ngọn lửa lớn dần theo số người đã luyện và bùng lên khi cả tổ đủ. Tổ chưa đủ 2 người: bếp nguội, vòng đá nét đứt.
 * Không có số điểm, không thứ hạng: chỉ "đã luyện / chưa".
 */
export function GoalFire({ goal, size = 64, className = "" }: { goal: WeeklyGoal; size?: number; className?: string }) {
  const n = Math.max(goal.total, goal.active ? goal.total : 2);
  const lit = goal.active ? goal.practiced : 0;
  const k = goal.active && goal.total > 0 ? goal.practiced / goal.total : 0;
  // Đá xếp theo cung phía trước bếp (trái → đáy → phải) cho giống vòng bếp nhìn nghiêng.
  const stones = Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const a = Math.PI * (0.9 - 0.8 * t); // trái → phải qua đáy
    return { x: 40 + 29 * Math.cos(a), y: 51 + 13 * Math.sin(a), on: i < lit };
  });
  const h = 10 + 26 * k; // chiều cao ngọn lửa
  return (
    <svg
      viewBox="0 0 80 72"
      width={size}
      height={(size * 72) / 80}
      role="img"
      aria-label={goalLabel(goal)}
      data-goal={goal.complete ? "complete" : goal.active ? "active" : "inactive"}
      className={`shrink-0 text-muted ${className}`}
      fill="none"
      stroke={INK}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* củi */}
      <path d="M29 48 L51 41M29 41 L51 48" strokeWidth={3} />
      {/* lửa */}
      {k > 0 ? (
        <>
          <path
            d={`M40 ${42 - h} C ${40 + h * 0.55} ${42 - h * 0.45}, ${40 + h * 0.5} 42, 40 44 C ${40 - h * 0.5} 42, ${40 - h * 0.55} ${42 - h * 0.45}, 40 ${42 - h} Z`}
            fill={AMBER}
            stroke={AMBER}
          />
          {goal.complete ? (
            <path d="M14 14 v6 M11 17 h6 M66 10 v6 M63 13 h6 M58 26 v4 M56 28 h4" stroke={AMBER} />
          ) : null}
        </>
      ) : (
        <path d="M40 38 c-2 -3 2 -5 0 -8 M46 36 c-1 -2 1 -3 0 -5" strokeDasharray="1 4" />
      )}
      {/* vòng đá: mỗi người một hòn */}
      {stones.map((s, i) => (
        <ellipse
          key={i}
          cx={s.x}
          cy={s.y}
          rx={6}
          ry={4.2}
          fill={s.on ? TEAL : "var(--color-surface)"}
          stroke={s.on ? TEAL : INK}
          strokeDasharray={goal.active ? undefined : "2 3"}
        />
      ))}
    </svg>
  );
}
