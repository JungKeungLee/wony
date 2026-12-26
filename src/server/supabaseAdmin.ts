import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "./http";
import { isBlockedNonProdWrite, NON_PROD_WRITE_BLOCKED } from "@/lib/prodGuard";

/**
 * 서버 전용 Supabase 클라이언트 - Cloudflare Secret SUPABASE_SECRET_KEY로만 만든다.
 * 이 키는 RLS를 거치지 않으므로 반드시 서버 API 안에서, 검증을 마친 요청에만 쓴다.
 * 키는 NEXT_PUBLIC_가 아니라서 빌드 결과물(클라이언트 번들·next-env)에 들어가지 않는다
 * (scripts/cf-strip-server-env.mjs가 제거하고 scripts/cf-check-secrets.mjs가 다시 확인).
 */

type ServerSecretName = "SUPABASE_SECRET_KEY" | "ADMIN_KEY" | "ADMIN_SIGNING_SECRET" | "TURNSTILE_SECRET_KEY";

export function serverSecret(name: ServerSecretName): string | null {
  const value = process.env[name];
  return value && value.length > 0 ? value : null;
}

let cached: { key: string; client: SupabaseClient } | null = null;

/** 서버 API가 쓰는 Supabase 주소. 로컬 테스트에서만 가짜 Supabase 서버(SUPABASE_SERVER_URL)로 보낼 수 있다(운영 빌드에서는 무시). */
function adminTargetUrl(): string | undefined {
  return (process.env.NODE_ENV !== "production" ? process.env.SUPABASE_SERVER_URL : undefined) || process.env.NEXT_PUBLIC_SUPABASE_URL;
}

/**
 * 사이트 주소가 운영 주소가 아니면(로컬·미리보기 URL·테스트 도메인) 운영 DB로 가는 쓰기 요청을 처리 전에 거부한다(prodGuard.ts).
 * 등록·관리자 API의 쓰기 진입점에서 가장 먼저 부른다. 로그인 확인 같은 읽기(GET)는 그대로 둔다.
 */
export function assertNoNonProdWrite(request: Request): void {
  const target = adminTargetUrl();
  if (target && isBlockedNonProdWrite(new URL(request.url).hostname, target, request.method)) {
    throw new ApiError(403, "non-prod-write-blocked", NON_PROD_WRITE_BLOCKED);
  }
}

/**
 * 새 형식 키(sb_secret_…)는 JWT가 아니라서 apikey 헤더로만 보내야 한다(Supabase API keys 문서의 Known limitations).
 * supabase-js는 로그인 세션이 없으면 키를 "Authorization: Bearer"로도 붙이는데, 그러면 Storage가 서버 키
 * 권한(RLS 우회)으로 인정하지 않아 업로드가 AccessDenied로 거부된다. 그 헤더만 지우고 나머지는 그대로 보낸다.
 * 예전 형식(JWT) 키면 아무것도 바꾸지 않는다.
 */
function apiKeyOnlyFetch(key: string): typeof fetch {
  const isNewFormatKey = key.startsWith("sb_secret_") || key.startsWith("sb_publishable_");
  return (input, init) => {
    if (!isNewFormatKey) return fetch(input, init);
    const headers = new Headers(init?.headers);
    if (headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
    return fetch(input, { ...init, headers });
  };
}

let submitCached: SupabaseClient | null = null;

/**
 * 방문자 등록(편지·팬아트·영상) 저장용 클라이언트 - 예전 버전에서 브라우저가 쓰던 것과 같은 공개 키(anon 권한)로
 * 저장한다. 공개 키로 허용되는 범위(승인된 상태로 INSERT, 팬아트·영상 썸네일 업로드)는 DB 정책이 정한다.
 * Turnstile·요청 횟수 제한·입력 검사·마감 시각은 서버 API가 그대로 먼저 확인한다. 관리자 API는 getAdminClient를 쓴다.
 */
export function getSubmitClient(): SupabaseClient {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const url = adminTargetUrl();
  if (!key || !url) throw new ApiError(503, "server-not-configured", "지금은 등록할 수 없습니다. 잠시 후 다시 시도해주세요.");
  submitCached ??= createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return submitCached;
}

export function getAdminClient(): SupabaseClient {
  const key = serverSecret("SUPABASE_SECRET_KEY");
  const url = adminTargetUrl();
  if (!key || !url) throw new ApiError(503, "server-not-configured", "지금은 등록할 수 없습니다. 잠시 후 다시 시도해주세요.");

  if (!cached || cached.key !== key) {
    cached = {
      key,
      client: createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { fetch: apiKeyOnlyFetch(key) },
      }),
    };
  }
  return cached.client;
}
