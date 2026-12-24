/**
 * 운영 사이트가 아닌 곳(로컬·자동화 테스트·외부 테스트 도메인·Cloudflare 미리보기 URL)에서 운영 DB 쓰기를 원천 차단한다.
 *
 * 로컬 미리보기·버전 미리보기 URL·테스트 도메인도 운영 Supabase 주소를 그대로 쓰므로,
 * 자동 클릭 테스트가 투표·편지·팬아트·영상·관리자 버튼을 누르면 운영 데이터가 바뀐다(2026-12-24 테스트 투표 사고).
 * 그래서 기본은 거부: 사이트 주소가 아래 운영 주소 목록과 정확히 같을 때만 운영 Supabase로 쓰기(읽기 외 요청)를 보낸다.
 * - 브라우저: supabase 클라이언트의 fetch에서 막는다(투표·등록·Storage 업로드 등 직접 쓰기 전부).
 * - 서버 API: /api/submit/*, /api/admin/* 의 쓰기 요청을 처리 전에 막는다.
 * 우회 설정은 두지 않는다. 쓰기 테스트는 Mock 서버(SUPABASE_SERVER_URL)나 별도 테스트 프로젝트 주소로만 한다.
 * 운영 도메인을 새로 연결하면(커스텀 도메인 등) 이 목록에 추가해야 그 주소에서 쓰기가 된다.
 */

/** 운영 Supabase 프로젝트 호스트(공개 주소 - 비밀값 아님). */
export const PRODUCTION_SUPABASE_HOST = "bmeyejwimpernhzihbjb.supabase.co";

/** 운영 DB 쓰기를 허용하는 운영 사이트 주소(정확히 일치만). 미리보기 URL(<버전>-woni-fansite…)은 여기에 해당하지 않는다. */
export const PRODUCTION_SITE_HOSTS: readonly string[] = ["woni-fansite.wony700.workers.dev"];

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function isProductionSiteHostname(hostname: string): boolean {
  return PRODUCTION_SITE_HOSTS.includes(hostname.toLowerCase().replace(/\.$/, ""));
}

export function isProductionSupabaseUrl(url: string): boolean {
  try {
    return new URL(url).hostname.toLowerCase() === PRODUCTION_SUPABASE_HOST;
  } catch {
    return false;
  }
}

/** 이 요청을 막아야 하는지(운영 사이트 주소가 아닌 곳에서 운영 DB로 가는 쓰기). */
export function isBlockedNonProdWrite(siteHostname: string, targetUrl: string, method: string): boolean {
  return !READ_METHODS.has(method.toUpperCase()) && isProductionSupabaseUrl(targetUrl) && !isProductionSiteHostname(siteHostname);
}

export const NON_PROD_WRITE_BLOCKED = "테스트·미리보기 환경에서는 운영 DB에 쓸 수 없습니다(NON_PROD_WRITE_BLOCKED).";

/** 브라우저용 supabase 클라이언트에 넣는 fetch - 운영 사이트 주소가 아니면 운영 DB 쓰기를 거부한다. */
export const guardedFetch: typeof fetch = (input, init) => {
  if (typeof window !== "undefined") {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET");
    if (isBlockedNonProdWrite(window.location.hostname, url, method)) {
      return Promise.reject(new Error(NON_PROD_WRITE_BLOCKED));
    }
  }
  return fetch(input, init);
};
