/**
 * 로컬·자동화 테스트에서 운영 DB 쓰기를 원천 차단한다.
 *
 * 로컬 미리보기(next dev, wrangler dev, 같은 공유기의 휴대폰 접속)도 운영 Supabase 주소를 그대로 쓰므로,
 * 자동 클릭 테스트가 투표·편지·팬아트·영상·관리자 버튼을 누르면 운영 데이터가 바뀐다(2026-12-24 테스트 투표 사고).
 * 그래서 사이트가 로컬·사설망 주소에서 열려 있으면, 운영 Supabase 프로젝트로 가는 읽기 외 요청을 모두 거부한다.
 * - 브라우저: supabase 클라이언트의 fetch에서 막는다(투표·등록·Storage 업로드 등 직접 쓰기 전부).
 * - 서버 API: /api/submit/*, /api/admin/* 의 쓰기 요청을 처리 전에 막는다.
 * 우회 설정은 두지 않는다. 쓰기 테스트는 Mock 서버(SUPABASE_SERVER_URL)나 별도 테스트 프로젝트 주소로만 한다.
 * 운영 주소(workers.dev 등)에서는 아무 영향이 없다.
 */

/** 운영 Supabase 프로젝트 호스트(공개 주소 - 비밀값 아님). */
export const PRODUCTION_SUPABASE_HOST = "bmeyejwimpernhzihbjb.supabase.co";

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** localhost·루프백·사설망(공유기 안 휴대폰 테스트)·.local 주소인지. */
export function isLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h === "::1" || h === "0.0.0.0") return true;
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}

export function isProductionSupabaseUrl(url: string): boolean {
  try {
    return new URL(url).hostname.toLowerCase() === PRODUCTION_SUPABASE_HOST;
  } catch {
    return false;
  }
}

/** 이 요청을 막아야 하는지(사이트가 로컬에서 열려 있고, 운영 DB로 가는 쓰기). */
export function isBlockedLocalProdWrite(siteHostname: string, targetUrl: string, method: string): boolean {
  return !READ_METHODS.has(method.toUpperCase()) && isLocalHostname(siteHostname) && isProductionSupabaseUrl(targetUrl);
}

export const LOCAL_PROD_WRITE_BLOCKED = "로컬·테스트 환경에서는 운영 DB에 쓸 수 없습니다(LOCAL_PROD_WRITE_BLOCKED).";

/** 브라우저용 supabase 클라이언트에 넣는 fetch - 로컬에서 운영 DB 쓰기를 거부한다. */
export const guardedFetch: typeof fetch = (input, init) => {
  if (typeof window !== "undefined") {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET");
    if (isBlockedLocalProdWrite(window.location.hostname, url, method)) {
      return Promise.reject(new Error(LOCAL_PROD_WRITE_BLOCKED));
    }
  }
  return fetch(input, init);
};
