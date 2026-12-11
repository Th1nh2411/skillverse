/**
 * "Mẹo nhanh" (D82): bài viết ngắn gắn một kỹ năng (và tùy chọn một mốc), có thẻ các bước và MỘT ảnh hoặc clip.
 * Độ dài là hằng số form (như D45) và trùng CHECK trong DB; giới hạn media / tần suất đọc từ app_config.tip_limits.
 */
import { z } from "zod";

export const TIP_TITLE_MAX = 80;
export const TIP_BODY_MAX = 1000;
export const TIP_MAX_STEPS = 8;
export const TIP_STEP_MAX = 140;

export const TIP_MEDIA_KINDS = ["image", "clip"] as const;
export type TipMediaKind = (typeof TIP_MEDIA_KINDS)[number];
/** Loại file xin URL upload: ảnh, clip, hoặc ảnh bìa (poster) của clip. */
export const TIP_UPLOAD_KINDS = ["image", "clip", "poster"] as const;
export type TipUploadKind = (typeof TIP_UPLOAD_KINDS)[number];

// ---------------------------------------------------------------------------
// Vệ sinh văn bản (dùng chung client + server; domain gọi lại để chắc chắn)
// ---------------------------------------------------------------------------

/** Ký tự điều khiển (trừ \n, \t) và ký tự vô hình (zero-width, đổi hướng chữ) — luôn bị bỏ. */
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;
/** Thẻ HTML / chú thích HTML. "a < b" hay "3 > 2" không bị coi là thẻ. */
const HTML_TAG = /<\s*\/?\s*[a-zA-Z!][^>]*>/;
/** Scheme không an toàn khi nội dung được biến thành liên kết. */
const UNSAFE_SCHEME = /(?:^|[^a-z0-9])(?:(?:javascript|vbscript)\s*:|data:[a-z]+\/|(?:file|blob|intent):\S)/i;

/** Một dòng: bỏ ký tự vô hình, gộp mọi khoảng trắng (kể cả xuống dòng) thành một dấu cách, cắt hai đầu. */
export function cleanTipLine(s: string): string {
  return s.normalize("NFC").replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
}

/** Nhiều dòng: gộp dấu cách / tab trong dòng, bỏ khoảng trắng cuối dòng, tối đa một dòng trống liên tiếp, cắt hai đầu. */
export function cleanTipBody(s: string): string {
  return s
    .normalize("NFC")
    .replace(INVISIBLE, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type TipTextIssue = "html" | "unsafe_link";

/** null nếu văn bản sạch; ngược lại loại vấn đề đầu tiên gặp. */
export function tipTextIssue(s: string): TipTextIssue | null {
  if (HTML_TAG.test(s)) return "html";
  if (UNSAFE_SCHEME.test(s)) return "unsafe_link";
  return null;
}

export const TIP_TEXT_ISSUE_MESSAGES: Record<TipTextIssue, string> = {
  html: "Mẹo chỉ gồm chữ thường, không dùng thẻ HTML.",
  unsafe_link: "Mẹo có liên kết không an toàn. Chỉ dùng liên kết http/https.",
};

function safeText<T extends z.ZodType<string>>(schema: T) {
  return schema.superRefine((v, ctx) => {
    const issue = tipTextIssue(v);
    if (issue) ctx.addIssue({ code: "custom", message: TIP_TEXT_ISSUE_MESSAGES[issue] });
  });
}

export const tipTitle = safeText(
  z.string().transform(cleanTipLine).pipe(z.string().min(3, "Tiêu đề ít nhất 3 ký tự").max(TIP_TITLE_MAX, `Tiêu đề tối đa ${TIP_TITLE_MAX} ký tự`)),
);
export const tipBody = safeText(
  z.string().transform(cleanTipBody).pipe(z.string().min(10, "Viết ít nhất 10 ký tự").max(TIP_BODY_MAX, `Nội dung tối đa ${TIP_BODY_MAX} ký tự`)),
);
export const tipStep = safeText(
  z.string().transform(cleanTipLine).pipe(z.string().min(1, "Bước trống").max(TIP_STEP_MAX, `Mỗi bước tối đa ${TIP_STEP_MAX} ký tự`)),
);
export const tipSteps = z.array(tipStep).max(TIP_MAX_STEPS, `Tối đa ${TIP_MAX_STEPS} bước`);

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

const slugSchema = z.string().regex(/^[a-z0-9-]{2,80}$/, "Mã không hợp lệ");
const handleSchema = z.string().regex(/^[a-z0-9_]{3,30}$/, "Tên người dùng không hợp lệ");
const cursor = z.string().min(1).max(500).optional();
const mediaKey = z.string().min(1).max(200);

/** tip.presignMedia — giới hạn thật kiểm ở server theo app_config.tip_limits / media_limits. */
export const tipPresignMediaInput = z.object({
  kind: z.enum(TIP_UPLOAD_KINDS),
  contentType: z.string().trim().min(1).max(100),
  sizeBytes: z.number().int().positive(),
});
export type TipPresignMediaInput = z.infer<typeof tipPresignMediaInput>;

/** Media đã tải lên: khóa do tip.presignMedia trả. `posterKey` chỉ đi kèm clip. */
export const tipMediaInput = z
  .object({
    kind: z.enum(TIP_MEDIA_KINDS),
    key: mediaKey,
    posterKey: mediaKey.optional(),
    /** Thời lượng clip (giây) do client đo — server so với media_limits.max_seconds. */
    durationS: z.number().int().min(1).max(3600).optional(),
  })
  .refine((m) => m.kind === "clip" || (m.posterKey === undefined && m.durationS === undefined), {
    message: "Ảnh bìa và thời lượng chỉ dùng cho clip",
    path: ["posterKey"],
  });
export type TipMediaInput = z.infer<typeof tipMediaInput>;

/** tip.create */
export const tipCreateInput = z.object({
  skillId: z.uuid(),
  skillLevelId: z.uuid().optional(),
  title: tipTitle,
  body: tipBody,
  steps: tipSteps.optional(),
  media: tipMediaInput.optional(),
});
export type TipCreateInput = z.infer<typeof tipCreateInput>;

/**
 * tip.update — chỉ gửi trường muốn đổi. `skillLevelId: null` = bỏ gắn mốc; `steps: []` = bỏ thẻ các bước.
 * Không đổi kỹ năng và media (muốn đổi thì xóa rồi đăng lại).
 */
export const tipUpdateInput = z
  .object({
    id: z.uuid(),
    title: tipTitle.optional(),
    body: tipBody.optional(),
    steps: tipSteps.optional(),
    skillLevelId: z.uuid().nullable().optional(),
  })
  .refine((v) => v.title !== undefined || v.body !== undefined || v.steps !== undefined || v.skillLevelId !== undefined, {
    message: "Chưa có gì để sửa",
  });
export type TipUpdateInput = z.infer<typeof tipUpdateInput>;

/** tip.get / tip.delete */
export const tipIdInput = z.object({ id: z.uuid() });
export type TipIdInput = z.infer<typeof tipIdInput>;

export const TIP_SORTS = ["top", "new"] as const;
export type TipSort = (typeof TIP_SORTS)[number];

/** tip.listBySkill (công khai). Con trỏ mờ, gắn với `sort` đã dùng. */
export const tipListBySkillInput = z.object({
  skillSlug: slugSchema,
  skillLevelId: z.uuid().optional(),
  sort: z.enum(TIP_SORTS).default("top"),
  cursor,
  limit: z.number().int().min(1).max(30).default(10),
});
export type TipListBySkillInput = z.infer<typeof tipListBySkillInput>;

/** tip.sitemap (công khai) — số mẹo tối đa cho một sơ đồ trang. */
export const TIP_SITEMAP_MAX = 2000;
export const tipSitemapInput = z.object({ limit: z.number().int().min(1).max(TIP_SITEMAP_MAX).default(TIP_SITEMAP_MAX) }).default({ limit: TIP_SITEMAP_MAX });
export type TipSitemapInput = z.infer<typeof tipSitemapInput>;

/** tip.listByUser (công khai). */
export const tipListByUserInput = z.object({
  handle: handleSchema,
  cursor,
  limit: z.number().int().min(1).max(30).default(10),
});
export type TipListByUserInput = z.infer<typeof tipListByUserInput>;
