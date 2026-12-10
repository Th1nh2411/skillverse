/**
 * Thẻ chia sẻ tổng kết tháng / năm 1200x630 cho next/og (D97). Cùng token màu và font với thẻ "Xong mốc".
 * Chỉ có tên hiển thị + các con số; không ảnh đại diện, không handle.
 */
import { ImageResponse } from "next/og";
import { highlightLine, STAT_LABEL, topStats, type RecapNumbers } from "@/components/retention/recap-copy";
import { C, loadFonts, OG_SIZE } from "./card";

export async function renderRecapCard(recap: RecapNumbers, displayName: string): Promise<ImageResponse> {
  const fonts = await loadFonts();
  const stats = topStats(recap, 4);
  const name = displayName.length > 26 ? `${displayName.slice(0, 25)}…` : displayName;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: C.bg,
          color: C.text,
          fontFamily: "Be Vietnam Pro",
          padding: "56px 72px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: C.muted }}>SkillVerse</div>
          <div
            style={{
              display: "flex",
              fontSize: 30,
              fontWeight: 700,
              color: C.accent,
              border: `3px dashed ${C.accent}`,
              borderRadius: 999,
              padding: "6px 26px",
            }}
          >
            {recap.monthLabel}
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 64, fontWeight: 700, lineHeight: 1.1, marginTop: 36 }}>{name}</div>
        <div style={{ display: "flex", fontSize: 34, fontWeight: 500, color: C.muted, marginTop: 14 }}>
          {highlightLine(recap.highlight, recap.month === null)}
        </div>
        <div style={{ display: "flex", gap: 24, marginTop: "auto" }}>
          {stats.map((s) => (
            <div
              key={s.key}
              style={{
                display: "flex",
                flexDirection: "column",
                flexGrow: 1,
                flexBasis: 0,
                background: C.surface,
                border: `2px solid ${C.border}`,
                borderRadius: 28,
                padding: "24px 28px",
              }}
            >
              <div style={{ display: "flex", fontSize: 96, fontWeight: 700, lineHeight: 1, color: s.key === "verified" ? C.threadRare : C.text }}>
                {String(s.value)}
              </div>
              <div style={{ display: "flex", fontSize: 26, fontWeight: 500, color: C.muted, marginTop: 10 }}>{STAT_LABEL[s.key]}</div>
            </div>
          ))}
          {stats.length === 0 ? (
            <div style={{ display: "flex", fontSize: 30, fontWeight: 500, color: C.muted }}>Học cái mới, khoe từng mốc.</div>
          ) : null}
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts,
      // Mã có thể bị thu hồi bất cứ lúc nào → không cho CDN giữ lâu.
      headers: { "Cache-Control": "public, max-age=300, s-maxage=600" },
    },
  );
}
