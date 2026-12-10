import { execFileSync, spawn } from "node:child_process";
import path from "node:path";
import { E2E_BASE_URL, e2eEnv } from "./env";
import { closeE2eDb, e2eDb } from "./helpers/db";

/**
 * Trước mỗi lượt chạy e2e:
 * 1. áp migration lên DB `skillverse_e2e`, xóa sạch rồi seed lại (SEED_RESET=1) bằng script seed của packages/db;
 * 2. warm-up: `next dev` biên dịch từng route ở lần gọi đầu (có thể > 10 s) → gọi trước mọi màn/procedure
 *    giai đoạn 1 để test không bị timeout ngẫu nhiên. (webServer của Playwright khởi động TRƯỚC globalSetup.)
 * E2E_SKIP_SEED=1 bỏ bước 1; E2E_SKIP_WARMUP=1 bỏ bước 2.
 */
export default async function globalSetup(): Promise<void> {
  keepAwake();
  if (process.env.E2E_SKIP_SEED !== "1") {
    const env: NodeJS.ProcessEnv = { ...process.env, ...e2eEnv(), SEED_RESET: "1" };
    const dbDir = path.resolve(import.meta.dirname, "../../../packages/db");
    const run = (args: string[]) =>
      execFileSync("pnpm", args, { cwd: dbDir, env, stdio: ["ignore", "inherit", "inherit"] });
    run(["exec", "prisma", "migrate", "deploy"]);
    await clearGrowthTables();
    run(["run", "seed"]);
  }
  if (process.env.E2E_SKIP_WARMUP !== "1") await warmUp();
}

/**
 * macOS: máy tự ngủ giữa lượt chạy (không ai chạm máy ~15 phút) làm trình duyệt đứng hình vài phút → test đang chạy
 * hết giờ ở một bước bất kỳ, nhìn như lỗi ngẫu nhiên. Giữ máy thức cho tới khi tiến trình Playwright này thoát.
 * Không có `caffeinate` (Linux / CI) thì bỏ qua.
 */
function keepAwake(): void {
  if (process.platform !== "darwin") return;
  try {
    const child = spawn("caffeinate", ["-i", "-m", "-s", "-w", String(process.pid)], { stdio: "ignore", detached: true });
    child.on("error", () => undefined);
    child.unref();
  } catch {
    // Không giữ được máy thức: vẫn chạy test như thường.
  }
}

/**
 * Bảng của giai đoạn tăng trưởng (sự kiện đo lường, giới hạn tần suất, mã đăng nhập) trỏ tới users nhưng
 * SEED_RESET chưa xóa chúng → xóa trước để lượt seed kế tiếp không vướng khóa ngoại và giới hạn tần suất
 * của lượt chạy trước không ảnh hưởng lượt này.
 */
async function clearGrowthTables(): Promise<void> {
  const db = e2eDb();
  for (const table of ["events", "rate_limits", "auth_email_codes"]) {
    await db.$executeRawUnsafe(`DELETE FROM ${table}`).catch(() => undefined);
  }
  await closeE2eDb();
}

const WARM_PAGES: Array<[handle: string | null, path: string]> = [
  [null, "/login"],
  ["nguoimoi", "/onboarding"],
  ["minhhoang", "/home"],
  ["minhhoang", "/profile"],
  ["minhhoang", "/skills/tree/sinh-ton"],
  ["minhhoang", "/skills/lua-bang-que"],
  ["minhhoang", "/discover"],
  // Giai đoạn 2
  ["minhhoang", "/proof/new?skill=that-nut-day"],
  ["minhhoang", "/review"],
  // Mở cửa cho khách
  [null, "/home"],
  [null, "/discover"],
  [null, "/skills/dan-len"],
  [null, "/skills/tree/thu-cong"],
  [null, "/u/minhhoang"],
];

const trpc = (p: string, input: unknown) =>
  `/api/trpc/${p}?input=${encodeURIComponent(JSON.stringify({ json: input }))}`;

const WARM_API: string[] = [
  trpc("discover.home", {}),
  trpc("skill.search", { query: "nút", limit: 5 }),
  trpc("profile.me", undefined),
  trpc("onboarding.options", undefined),
  trpc("review.queue", undefined),
];

async function devLoginCookie(handle: string): Promise<string | null> {
  const res = await fetch(`${E2E_BASE_URL}/api/dev/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ handle }),
    signal: AbortSignal.timeout(180_000),
  }).catch(() => null);
  if (!res?.ok) return null;
  const set = res.headers.getSetCookie().find((c) => /session-token=/.test(c));
  return set ? set.split(";")[0]! : null;
}

async function warmUp(): Promise<void> {
  const started = Date.now();
  const cookies = new Map<string, string | null>();
  const cookieFor = async (h: string) => {
    if (!cookies.has(h)) cookies.set(h, await devLoginCookie(h));
    return cookies.get(h) ?? null;
  };
  const get = async (url: string, cookie: string | null) => {
    try {
      const res = await fetch(`${E2E_BASE_URL}${url}`, {
        headers: cookie ? { cookie } : {},
        redirect: "manual",
        signal: AbortSignal.timeout(180_000),
      });
      await res.arrayBuffer();
      return res.status;
    } catch {
      return 0;
    }
  };
  const report: string[] = [];
  for (const [handle, p] of WARM_PAGES) {
    report.push(`${p} ${await get(p, handle ? await cookieFor(handle) : null)}`);
  }
  const me = await cookieFor("minhhoang");
  for (const u of WARM_API) report.push(`${u.split("?")[0]} ${await get(u, me)}`);
  console.log(`[e2e warm-up ${Math.round((Date.now() - started) / 1000)}s] ${report.join(", ")}`);
}
