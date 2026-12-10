/**
 * Bản đồ đường mòn (D105): toàn bộ cây kỹ năng dưới dạng các "vùng" (= danh mục) với gợi ý vị trí ổn định cho từng nút,
 * để UI vẽ SVG. CHỈ ĐỌC. Trạng thái theo người xem (đã làm / đã xác thực / đã mở khóa) lấy NGUYÊN từ getSkillTree —
 * không có quy tắc mở khóa hay quyền xem nào được viết lại ở đây.
 */
import type { Db } from "./db";
import type { Rarity } from "./rarity";
import { getSkillTree, type SkillNodeState, type SkillTree } from "./skills";

export type MapNode = {
  slug: string;
  name: string;
  rarity: Rarity;
  /** Gợi ý vị trí trong vùng, 0–1. y = chặng trên đường mòn (0 = điểm xuất phát), x = vị trí ngang trong chặng. */
  x: number;
  y: number;
  /** Chặng (độ sâu trong đồ thị kỹ năng cha → con của vùng), bắt đầu từ 0. */
  depth: number;
  /** Kỹ năng cha (kể cả ở vùng khác) và người xem đã đạt chưa. */
  prerequisites: { slug: string; name: string; requiredLevel: number; requiredLevelTitle: string | null; met: boolean }[];
  /** Tiến độ tự đánh dấu của người xem (≥ verifiedLevel); 0 với khách. */
  selfLevel: number;
  /** Số mốc đã được cộng đồng xác thực của người xem; 0 với khách. */
  verifiedLevel: number;
  maxLevel: number;
  state: SkillNodeState;
  /** = state khác "locked" (mọi kỹ năng cha đã đạt mốc yêu cầu). */
  unlocked: boolean;
};

export type MapRegion = {
  slug: string;
  name: string;
  skills: MapNode[];
  /** Đường mòn nối các nút TRONG vùng (slug cha → slug con). */
  trails: { from: string; to: string; requiredLevel: number }[];
  unlockedCount: number;
  totalCount: number;
};

export type SkillMap = { regions: MapRegion[] };

/** FNV-1a 32 bit → [0, 1). Hạt giống là chuỗi (slug) nên kết quả không đổi giữa các lần chạy / máy. */
export function seededUnit(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0x100000000;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Bố cục tất định của một vùng — CHỈ phụ thuộc slug các nút và các cạnh trong vùng (không phụ thuộc thứ tự đầu vào,
 * thời gian hay người xem):
 * - depth = đường đi dài nhất từ một nút gốc (nút không có cha trong vùng); chu trình (không nên có) bị cắt an toàn;
 * - y = (depth + 0,5) / số chặng; trong mỗi chặng các nút xếp theo vị trí trung bình của cha rồi theo slug;
 * - x = (thứ tự + 0,5) / số nút của chặng, xê dịch nhẹ theo hàm băm của slug để đường mòn trông tự nhiên.
 */
export function layoutRegion(
  slugs: string[],
  edges: { from: string; to: string }[],
): Map<string, { x: number; y: number; depth: number }> {
  const nodes = [...new Set(slugs)].sort();
  const inRegion = new Set(nodes);
  const parents = new Map<string, string[]>();
  for (const e of edges) {
    if (!inRegion.has(e.from) || !inRegion.has(e.to) || e.from === e.to) continue;
    parents.set(e.to, [...(parents.get(e.to) ?? []), e.from].sort());
  }
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const depthOf = (slug: string): number => {
    const known = depth.get(slug);
    if (known !== undefined) return known;
    if (visiting.has(slug)) return 0;
    visiting.add(slug);
    const d = Math.max(-1, ...(parents.get(slug) ?? []).map(depthOf)) + 1;
    visiting.delete(slug);
    depth.set(slug, d);
    return d;
  };
  for (const n of nodes) depthOf(n);
  const rows = Math.max(0, ...depth.values()) + 1;
  const out = new Map<string, { x: number; y: number; depth: number }>();
  for (let d = 0; d < rows; d++) {
    const row = nodes.filter((n) => depth.get(n) === d);
    const anchor = (n: string) => {
      const xs = (parents.get(n) ?? []).map((p) => out.get(p)?.x).filter((x): x is number => x !== undefined);
      return xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : 0.5;
    };
    const anchors = new Map(row.map((n) => [n, anchor(n)]));
    row.sort((a, b) => anchors.get(a)! - anchors.get(b)! || (a < b ? -1 : a > b ? 1 : 0));
    const step = 1 / row.length;
    for (const [i, n] of row.entries()) {
      const jitterX = (seededUnit(n) - 0.5) * step * 0.4;
      const jitterY = (seededUnit(`${n}#y`) - 0.5) * (1 / rows) * 0.3;
      out.set(n, {
        x: round3(Math.min(0.96, Math.max(0.04, (i + 0.5) * step + jitterX))),
        y: round3(Math.min(0.97, Math.max(0.03, (d + 0.5) / rows + jitterY))),
        depth: d,
      });
    }
  }
  return out;
}

function toRegion(tree: SkillTree): MapRegion {
  const slugOf = new Map(tree.nodes.map((n) => [n.skillId, n.slug]));
  const trails = tree.edges
    .map((e) => ({ from: slugOf.get(e.parentSkillId), to: slugOf.get(e.childSkillId), requiredLevel: e.requiredLevel }))
    .filter((e): e is { from: string; to: string; requiredLevel: number } => !!e.from && !!e.to)
    .sort((a, b) => (a.from + ">" + a.to < b.from + ">" + b.to ? -1 : 1));
  const layout = layoutRegion(
    tree.nodes.map((n) => n.slug),
    trails,
  );
  const skills: MapNode[] = tree.nodes
    .map((n) => {
      const pos = layout.get(n.slug) ?? { x: 0.5, y: 0.5, depth: 0 };
      return {
        slug: n.slug,
        name: n.name,
        rarity: n.rarity,
        x: pos.x,
        y: pos.y,
        depth: pos.depth,
        prerequisites: n.prerequisites.map((p) => ({
          slug: p.slug,
          name: p.name,
          requiredLevel: p.requiredLevel,
          requiredLevelTitle: p.requiredLevelTitle,
          met: p.met,
        })),
        selfLevel: n.selfLevel,
        verifiedLevel: n.level,
        maxLevel: n.maxLevel,
        state: n.state,
        unlocked: n.state !== "locked",
      };
    })
    .sort((a, b) => a.depth - b.depth || a.x - b.x || (a.slug < b.slug ? -1 : 1));
  return {
    slug: tree.category.slug,
    name: tree.category.name,
    skills,
    trails,
    unlockedCount: tree.unlockedCount,
    totalCount: tree.totalCount,
  };
}

const GUEST_TTL_MS = 60_000;
let guestCache: { at: number; value: SkillMap } | undefined;

/** Bỏ cache bản đồ của khách (test; sau khi biên tập viên đổi cây kỹ năng thì tự hết hạn sau 60 giây). */
export function clearSkillMapCache(): void {
  guestCache = undefined;
}

/**
 * Bản đồ mọi vùng (công khai; người xem tùy chọn). Mỗi vùng = một lần getSkillTree của danh mục đó. Bản của khách
 * không phụ thuộc người xem nên được giữ 60 giây trong bộ nhớ instance (`cacheMs: 0` để tắt); bản của người đã đăng
 * nhập luôn đọc trực tiếp. Vùng xếp theo tên; danh mục chưa có kỹ năng hoạt động bị bỏ qua.
 */
export async function getSkillMap(db: Db, p: { userId?: string | null; cacheMs?: number } = {}): Promise<SkillMap> {
  const ttl = p.cacheMs ?? GUEST_TTL_MS;
  const guest = !p.userId;
  if (guest && ttl > 0 && guestCache && Date.now() - guestCache.at < ttl) return guestCache.value;
  const cats = await db.category.findMany({
    where: { skills: { some: { status: "active" } } },
    orderBy: [{ name: "asc" }, { slug: "asc" }],
    select: { slug: true },
  });
  const regions: MapRegion[] = [];
  // Tuần tự theo vùng: mỗi getSkillTree đã chạy nhiều truy vấn, không mở song song để khỏi chiếm hết pool kết nối nhỏ.
  for (const c of cats) regions.push(toRegion(await getSkillTree(db, { userId: p.userId ?? null, categorySlug: c.slug })));
  const value: SkillMap = { regions };
  if (guest && ttl > 0) guestCache = { at: Date.now(), value };
  return value;
}
