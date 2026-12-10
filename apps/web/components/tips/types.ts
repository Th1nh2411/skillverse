import type { RouterOutputs } from "@skillverse/api";

export type TipView = RouterOutputs["tip"]["get"];
export type FeedItem = RouterOutputs["home"]["feed"]["items"][number];
export type TipMedia = NonNullable<TipView["media"]>;

/** Dạng chung cho thẻ mẹo, dù đến từ bảng tin (`kind: "tip"`) hay từ `tip.*`. */
export type TipCardData = {
  id: string;
  title: string;
  body: string;
  steps: string[];
  milestone: { skillLevelId: string; level: number; title: string | null } | null;
  media: TipMedia | null;
  createdAt: Date;
  edited: boolean;
  author: { handle: string; displayName: string; isFounding: boolean };
  skill: { slug: string; name: string } | null;
  likeCount: number;
  commentCount: number;
  saveCount: number;
  /** Cảm xúc người xem đang bật (rỗng khi là khách). */
  myReactions: string[];
  saved: boolean;
};

export function tipFromView(t: TipView): TipCardData {
  return {
    id: t.id,
    title: t.title,
    body: t.body,
    steps: t.steps,
    milestone: t.milestone,
    media: t.media,
    createdAt: t.createdAt,
    edited: t.editedAt !== null,
    author: t.author,
    skill: { slug: t.skill.slug, name: t.skill.name },
    likeCount: t.likeCount,
    commentCount: t.commentCount,
    saveCount: t.saveCount,
    myReactions: t.myReactions,
    saved: t.saved,
  };
}

/** Item bảng tin kind = "tip" → thẻ mẹo; item khác → null. */
export function tipFromFeed(it: FeedItem): TipCardData | null {
  if (it.kind !== "tip" || !it.tip) return null;
  return {
    id: it.id,
    title: it.tip.title,
    body: it.body ?? "",
    steps: it.tip.steps,
    milestone: it.tip.milestone,
    media: it.tip.media,
    createdAt: it.createdAt,
    edited: it.tip.editedAt !== null,
    author: it.author,
    skill: it.skill ? { slug: it.skill.slug, name: it.skill.name } : null,
    likeCount: it.likeCount,
    commentCount: it.commentCount,
    saveCount: it.tip.saveCount,
    myReactions: it.myReactions ?? [],
    saved: Boolean(it.saved),
  };
}
