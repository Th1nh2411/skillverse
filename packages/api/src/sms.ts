/**
 * Kênh gửi mã xác thực số điện thoại (D111, D112). Chọn bằng biến môi trường — đổi nhà cung cấp KHÔNG cần sửa mã:
 *   SMS_PROVIDER=console  in mã ra log server (dev / thử nghiệm; không gửi gì cả)
 *   SMS_PROVIDER=http     gọi một HTTP API bất kỳ (SMS brandname, Zalo ZNS…) theo mẫu trong SMS_HTTP_*
 * Bỏ trống: `console` khi không phải production, TẮT (null) trên production — không bao giờ lặng lẽ in mã ra log thật.
 * Khóa mã hóa số điện thoại: PHONE_ENC_KEY, dự phòng AUTH_SECRET.
 */
import { derivePhoneKeys, type PhoneKeys, type SmsProvider } from "@skillverse/domain";
import { maskPhone } from "@skillverse/validation";

type Env = Record<string, string | undefined>;
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Dev: in mã ra console (số điện thoại đã che). */
export function createConsoleSms(log: (line: string) => void = (l) => console.log(l)): SmsProvider {
  return {
    name: "console",
    async send(toE164, text) {
      log(`[sms:console] tới ${maskPhone(toE164)}: ${text}`);
    },
  };
}

export type HttpSmsConfig = {
  url: string;
  /** Giá trị header Authorization (vd. "Bearer abc"). */
  auth?: string;
  /** Header bổ sung (vd. { "access_token": "…" } cho Zalo ZNS). */
  headers?: Record<string, string>;
  /**
   * Mẫu thân JSON. Chỗ giữ chỗ (được thay bằng chuỗi ĐÃ escape JSON, đặt trong dấu nháy của mẫu):
   * {{to}} = +84912345678 · {{to_plain}} = 84912345678 · {{to_local}} = 0912345678 · {{text}} · {{code}} · {{ttl}} (phút)
   */
  bodyTemplate?: string;
  /** Regex thử trên thân phản hồi: nhiều nhà cung cấp trả HTTP 200 cả khi lỗi (vd. `"error"\s*:\s*0`). */
  okPattern?: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
};

export const DEFAULT_SMS_BODY = '{"to":"{{to}}","text":"{{text}}"}';

const esc = (v: string) => JSON.stringify(v).slice(1, -1);

export function renderSmsBody(template: string, v: { to: string; text: string; code: string; ttl: number }): string {
  const plain = v.to.replace(/^\+/, "");
  const map: Record<string, string> = {
    to: v.to,
    to_plain: plain,
    to_local: `0${plain.replace(/^84/, "")}`,
    text: v.text,
    code: v.code,
    ttl: String(v.ttl),
  };
  return template.replace(/\{\{(\w+)\}\}/g, (m, k: string) => (k in map ? esc(map[k]!) : m));
}

/** Nhà cung cấp HTTP chung. Thành công = HTTP 2xx (và khớp `okPattern` nếu có); còn lại ném lỗi (không kèm số điện thoại). */
export function createHttpSms(cfg: HttpSmsConfig): SmsProvider {
  const ok = cfg.okPattern ? new RegExp(cfg.okPattern) : null;
  return {
    name: "http",
    async send(toE164, text, meta) {
      const body = renderSmsBody(cfg.bodyTemplate || DEFAULT_SMS_BODY, { to: toE164, text, code: meta?.code ?? "", ttl: meta?.ttlMinutes ?? 0 });
      const res = await (cfg.fetchImpl ?? fetch)(cfg.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(cfg.auth ? { Authorization: cfg.auth } : {}), ...cfg.headers },
        body,
        signal: AbortSignal.timeout(cfg.timeoutMs ?? 8000),
      });
      const out = await res.text().catch(() => "");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (ok && !ok.test(out)) throw new Error("Phản hồi của nhà cung cấp không khớp SMS_HTTP_OK_PATTERN");
    },
  };
}

function parseHeaders(raw: string | undefined): Record<string, string> | undefined {
  if (!raw) return undefined;
  try {
    const v = JSON.parse(raw) as unknown;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, String(x)]));
    }
  } catch {
    // rơi xuống dưới
  }
  throw new Error("SMS_HTTP_HEADERS phải là một đối tượng JSON");
}

/** Nhà cung cấp theo biến môi trường; null = chưa cấu hình (phone.start trả SMS_FAILED). */
export function smsFromEnv(env: Env = process.env): SmsProvider | null {
  const kind = (env.SMS_PROVIDER || (env.NODE_ENV === "production" ? "" : "console")).trim().toLowerCase();
  if (kind === "console") return createConsoleSms();
  if (kind === "http") {
    if (!env.SMS_HTTP_URL) return null;
    return createHttpSms({
      url: env.SMS_HTTP_URL,
      auth: env.SMS_HTTP_AUTH || undefined,
      headers: parseHeaders(env.SMS_HTTP_HEADERS),
      bodyTemplate: env.SMS_HTTP_BODY || undefined,
      okPattern: env.SMS_HTTP_OK_PATTERN || undefined,
    });
  }
  return null;
}

let cachedSms: { key: string; sms: SmsProvider | null } | undefined;

/** Bản dùng chung của instance (tạo lại khi biến môi trường đổi). */
export function getSmsProvider(env: Env = process.env): SmsProvider | null {
  const key = [env.NODE_ENV, env.SMS_PROVIDER, env.SMS_HTTP_URL, env.SMS_HTTP_AUTH, env.SMS_HTTP_HEADERS, env.SMS_HTTP_BODY, env.SMS_HTTP_OK_PATTERN].join("\n");
  if (cachedSms?.key !== key) cachedSms = { key, sms: smsFromEnv(env) };
  return cachedSms.sms;
}

/** Bí mật dẫn xuất khóa số điện thoại: PHONE_ENC_KEY (nên đặt riêng, KHÔNG BAO GIỜ đổi), dự phòng AUTH_SECRET. */
export function phoneSecretFromEnv(env: Env = process.env): string | null {
  return env.PHONE_ENC_KEY || env.AUTH_SECRET || null;
}

let cachedKeys: { secret: string; keys: PhoneKeys } | undefined;

export function phoneKeysFor(secret: string): PhoneKeys {
  if (cachedKeys?.secret !== secret) cachedKeys = { secret, keys: derivePhoneKeys(secret) };
  return cachedKeys.keys;
}
