import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "./http";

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

export function getAdminClient(): SupabaseClient {
  const key = serverSecret("SUPABASE_SECRET_KEY");
  // 로컬 테스트에서만 가짜 Supabase 서버로 보낼 수 있다(운영 빌드에서는 무시).
  const url =
    (process.env.NODE_ENV !== "production" ? process.env.SUPABASE_SERVER_URL : undefined) ||
    process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url) throw new ApiError(503, "server-not-configured", "지금은 등록할 수 없습니다. 잠시 후 다시 시도해주세요.");

  if (!cached || cached.key !== key) {
    cached = {
      key,
      client: createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      }),
    };
  }
  return cached.client;
}
