"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { SQUAD_NAME_MAX, squadName } from "@skillverse/validation";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { squadErrorHandled, squadErrorText } from "@/lib/squad-errors";
import { useTRPC } from "@/lib/trpc";

export type SquadSkillOption = { skillId: string; name: string };

/**
 * Sheet lập tổ đội (D109): tên tổ + kỹ năng (cố định khi mở từ trang kỹ năng, chọn trong danh sách khi mở từ /squads).
 * Lỗi tuổi / số điện thoại do sheet dùng chung xử lý; xác minh số xong thì tự tạo lại (D116).
 */
export function CreateSquadSheet({
  open,
  onClose,
  skills,
}: {
  open: boolean;
  onClose: () => void;
  /** Một kỹ năng → cố định; nhiều → hiện ô chọn. */
  skills: SquadSkillOption[];
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Lập tổ đội">
      {open ? <CreateForm skills={skills} /> : null}
    </Sheet>
  );
}

function CreateForm({ skills }: { skills: SquadSkillOption[] }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState("");
  const [skillId, setSkillId] = useState(skills.length === 1 ? skills[0]!.skillId : "");
  const [error, setError] = useState<string | null>(null);
  const create = useMutation(
    trpc.squad.create.mutationOptions({
      onSuccess: (r) => {
        void qc.invalidateQueries({ queryKey: trpc.squad.pathKey() });
        router.push(`/squads/${r.id}`);
      },
      onError: (e) => setError(squadErrorHandled(e) ? null : squadErrorText(e, "Chưa lập được tổ. Thử lại nhé.")),
    }),
  );
  const parsed = squadName.safeParse(name);
  const nameError = name.trim() !== "" && !parsed.success ? (parsed.error.issues[0]?.message ?? "Tên tổ chưa hợp lệ") : null;
  const message = nameError ?? error;
  return (
    <form
      noValidate
      className="flex flex-col gap-3 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (parsed.success && skillId) create.mutate({ skillId, name: parsed.data });
      }}
    >
      <p className="text-sm leading-snug">2 đến 5 người cùng luyện một kỹ năng. Không xếp hạng, chỉ rủ nhau giữ nhịp.</p>
      {skills.length > 1 ? (
        <>
          <label htmlFor={`${id}-skill`} className="sr-only">
            Kỹ năng
          </label>
          <select
            id={`${id}-skill`}
            name="skill"
            required
            value={skillId}
            onChange={(e) => setSkillId(e.target.value)}
            className="min-h-[52px] w-full field px-4 text-body font-semibold"
          >
            <option value="" disabled>
              Chọn kỹ năng
            </option>
            {skills.map((s) => (
              <option key={s.skillId} value={s.skillId}>
                {s.name}
              </option>
            ))}
          </select>
        </>
      ) : skills[0] ? (
        <p className="text-body font-semibold text-text">{skills[0].name}</p>
      ) : null}
      <label htmlFor={`${id}-name`} className="sr-only">
        Tên tổ
      </label>
      <input
        id={`${id}-name`}
        name="name"
        type="text"
        autoComplete="off"
        maxLength={SQUAD_NAME_MAX}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setError(null);
        }}
        aria-invalid={Boolean(nameError)}
        aria-describedby={message ? `${id}-err` : undefined}
        placeholder="Tên tổ, ví dụ Tổ nút dây…"
        className="min-h-[52px] w-full field px-4 text-body font-semibold"
      />
      {message ? (
        <p id={`${id}-err`} role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}
      <Button type="submit" disabled={!parsed.success || !skillId || create.isPending} className="w-full">
        {create.isPending ? "Đang lập…" : "Lập tổ"}
      </Button>
    </form>
  );
}
