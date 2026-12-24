import { getCloudflareContext } from "@opennextjs/cloudflare";
import { ApiError } from "./http";

/**
 * 방문자(IP)별 요청 제한. 사이트 전체 한도는 두지 않는다(방송 중 동시 등록을 막지 않기 위해).
 * 1) Cloudflare Workers Rate Limiting 바인딩(wrangler.jsonc ratelimits)이 있으면 먼저 사용 - 같은
 *    Cloudflare 지역 안의 모든 Worker 인스턴스가 공유한다.
 * 2) 바인딩이 없거나(로컬 개발, 미지원 환경) 실패하면 이 Worker 인스턴스 메모리의 이동 창 방식으로 제한한다.
 * 같은 통신사 IP를 여럿이 함께 쓰는 경우를 고려해 한도는 넉넉히 잡는다.
 */

type LimiterBinding = { limit(options: { key: string }): Promise<{ success: boolean }> };

export type LimitKind = "login" | "admin" | "letter" | "fanArt" | "video";

const RULES: Record<LimitKind, { binding: string; limit: number; windowMs: number }> = {
  login: { binding: "RL_LOGIN", limit: 5, windowMs: 60_000 },
  admin: { binding: "RL_ADMIN", limit: 60, windowMs: 60_000 },
  letter: { binding: "RL_SUBMIT", limit: 5, windowMs: 60_000 },
  fanArt: { binding: "RL_SUBMIT", limit: 5, windowMs: 60_000 },
  video: { binding: "RL_SUBMIT", limit: 5, windowMs: 60_000 },
};

const memory = new Map<string, number[]>();

function memoryAllow(key: string, limit: number, windowMs: number, now: number): boolean {
  const recent = (memory.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    memory.set(key, recent);
    return false;
  }
  recent.push(now);
  memory.set(key, recent);
  if (memory.size > 5000) {
    for (const [k, times] of memory) if (times.every((t) => now - t >= windowMs)) memory.delete(k);
  }
  return true;
}

async function bindingAllow(name: string, key: string): Promise<boolean> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    const binding = (env as unknown as Record<string, LimiterBinding | undefined>)[name];
    if (!binding?.limit) return true;
    return (await binding.limit({ key })).success;
  } catch {
    return true; // 바인딩을 못 쓰면 메모리 제한만 적용
  }
}

export async function enforceRateLimit(kind: LimitKind, ip: string): Promise<void> {
  const rule = RULES[kind];
  const key = `${kind}:${ip}`;
  const allowed = memoryAllow(key, rule.limit, rule.windowMs, Date.now()) && (await bindingAllow(rule.binding, key));
  if (!allowed) throw new ApiError(429, "rate-limited", "요청이 많아요. 잠시 후 다시 시도해주세요.");
}

/** 관리자 로그인 실패 누적 - 15분 안에 5번 틀리면 15분 동안 같은 IP의 로그인을 막는다. */
const loginFailures = new Map<string, number[]>();
const LOCK_WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 5;

export function assertLoginNotLocked(ip: string): void {
  const now = Date.now();
  const recent = (loginFailures.get(ip) ?? []).filter((t) => now - t < LOCK_WINDOW_MS);
  loginFailures.set(ip, recent);
  if (recent.length >= MAX_FAILURES) {
    throw new ApiError(429, "login-locked", "로그인 시도가 너무 많아요. 15분 뒤에 다시 시도해주세요.");
  }
}

export function recordLoginFailure(ip: string): void {
  loginFailures.set(ip, [...(loginFailures.get(ip) ?? []), Date.now()]);
}

export function clearLoginFailures(ip: string): void {
  loginFailures.delete(ip);
}
