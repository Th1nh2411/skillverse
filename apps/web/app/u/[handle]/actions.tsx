"use client";
import { useMutation } from "@tanstack/react-query";
import { Check, MessageCircle, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ageErrorOf } from "@/lib/age";
import { useGate } from "@/components/gate";
import { useTRPC } from "@/lib/trpc";

export function FollowButton({ handle, initial }: { handle: string; initial: boolean }) {
  const trpc = useTRPC();
  const [on, setOn] = useState(initial);
  const { requireAccount } = useGate();
  const follow = useMutation(trpc.social.follow.mutationOptions({ onError: () => setOn(false) }));
  const unfollow = useMutation(trpc.social.unfollow.mutationOptions({ onError: () => setOn(true) }));
  const busy = follow.isPending || unfollow.isPending;
  return (
    <Button
      size="md"
      className="whitespace-nowrap"
      variant={on ? "secondary" : "primary"}
      aria-pressed={on}
      disabled={busy}
      onClick={() => {
        if (!requireAccount("follow")) return;
        setOn(!on);
        if (on) unfollow.mutate({ handle });
        else follow.mutate({ handle });
      }}
    >
      {on ? <Check size={18} aria-hidden /> : <UserPlus size={18} aria-hidden />}
      {on ? "Đã theo dõi" : "Theo dõi"}
    </Button>
  );
}

export function MessageButton({ handle }: { handle: string }) {
  const trpc = useTRPC();
  const router = useRouter();
  const { requireAccount } = useGate();
  const open = useMutation(trpc.message.open.mutationOptions({ onSuccess: (r) => router.push(`/messages/${r.threadId}`) }));
  // Lỗi tuổi đã có sheet riêng (GateProvider): không lặp lại bằng dòng chữ đỏ dưới nút.
  const ageError = open.error ? ageErrorOf(open.error) !== null : false;
  return (
    <div className="flex flex-col">
      <Button size="md" variant="secondary" disabled={open.isPending} onClick={() => requireAccount("message") && open.mutate({ handle })}>
        <MessageCircle size={18} aria-hidden />
        Nhắn tin
      </Button>
      {open.error && !ageError ? (
        <p role="alert" className="pt-1 text-caption text-danger">
          {open.error.message}
        </p>
      ) : null}
    </div>
  );
}
