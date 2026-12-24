import { ApiError } from "./http";
import { sha256 } from "./signing";
import { serverSecret } from "./supabaseAdmin";

/**
 * Cloudflare Turnstile 서버 검증. 토큰은 한 번만 쓸 수 있다 - Cloudflare가 재사용을 거절하고
 * (timeout-or-duplicate), 그 판정이 지역 간에 늦게 맞춰질 수 있어 이 인스턴스에서도 쓴 토큰을 기억해 막는다.
 * 비밀값이 없으면 검증 없이 통과시키지 않고 등록을 거절한다(fail closed).
 */

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TOKEN_TTL_MS = 5 * 60_000;
const usedTokens = new Map<string, number>();

/** Cloudflare 공식 테스트용 비밀값(항상 통과/실패) - 이때는 hostname·action이 실제 값과 다르게 온다. */
const TEST_SECRETS = new Set([
  "1x0000000000000000000000000000000AA",
  "2x0000000000000000000000000000000AA",
  "3x0000000000000000000000000000000AA",
]);
function isTestSecret(secret: string): boolean {
  return TEST_SECRETS.has(secret);
}

interface SiteverifyResult {
  success: boolean;
  "error-codes"?: string[];
  hostname?: string;
  action?: string;
}

export async function verifyTurnstile(request: Request, token: unknown, action: string, ip: string): Promise<void> {
  const secret = serverSecret("TURNSTILE_SECRET_KEY");
  if (!secret) throw new ApiError(503, "captcha-not-configured", "지금은 등록할 수 없습니다. 잠시 후 다시 시도해주세요.");
  if (typeof token !== "string" || token.length < 10 || token.length > 2048) {
    throw new ApiError(400, "captcha-required", "보안 확인을 완료해주세요.");
  }

  const now = Date.now();
  for (const [key, expiresAt] of usedTokens) if (expiresAt <= now) usedTokens.delete(key);
  const tokenKey = await sha256(token);
  if (usedTokens.has(tokenKey)) throw new ApiError(400, "captcha-reused", "보안 확인을 다시 해주세요.");
  usedTokens.set(tokenKey, now + TOKEN_TTL_MS);

  const form = new FormData();
  form.set("secret", secret);
  form.set("response", token);
  if (ip !== "local") form.set("remoteip", ip);

  let result: SiteverifyResult;
  try {
    const res = await fetch(SITEVERIFY, { method: "POST", body: form, signal: AbortSignal.timeout(8000) });
    result = (await res.json()) as SiteverifyResult;
  } catch {
    throw new ApiError(503, "captcha-unavailable", "보안 확인 서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.");
  }

  if (!result.success) {
    const expired = result["error-codes"]?.includes("timeout-or-duplicate");
    throw new ApiError(400, expired ? "captcha-expired" : "captcha-failed", "보안 확인을 다시 해주세요.");
  }
  if (!isTestSecret(secret)) {
    if (result.hostname !== new URL(request.url).hostname || result.action !== action) {
      throw new ApiError(400, "captcha-failed", "보안 확인을 다시 해주세요.");
    }
  }
}
