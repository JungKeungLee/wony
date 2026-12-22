import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_UI_COOKIE_NAME,
  CONTRIBUTE_ALLOWED_PATHS,
  getBaseSiteMode,
  PREVIEW_COOKIE_NAME,
  PREVIEW_QUERY_KEY,
  type SiteMode,
} from "@/lib/siteMode";
import {
  createPreviewCookieValue,
  isValidPreviewKey,
  PREVIEW_COOKIE_MAX_AGE_SECONDS,
  verifyPreviewCookieValue,
} from "@/lib/previewAuth";

/**
 * WONY 팬사이트 · contribute(참여용 사전 공개) 모드에서 정식 공개용 URL을 직접
 * 입력해도 열리지 않도록 막는다. Navigation/Footer에서 메뉴를 숨기는 것만으로는
 * 부족하다는 요청에 따라, 모든 페이지 요청을 여기서 한 번 더 검사한다.
 *
 * Next.js 16부터 이 파일 규칙의 이름이 "middleware"에서 "proxy"로 바뀌었다
 * (node_modules/next/dist/docs/.../file-conventions/proxy.md 참고) - 동작은
 * middleware 시절과 동일하고, 파일명/함수명만 proxy로 바뀐 것이다.
 *
 * - public 모드(NEXT_PUBLIC_SITE_MODE=public)면 모든 요청을 public 정적 버전으로 연결한다.
 * - contribute 모드라도 FULL_PREVIEW_KEY와 일치하는 ?previewFull=값이 오면,
 *   이후 요청부터는 public처럼 보이도록 서명된 쿠키를 심어준다(개발자용 전체 미리보기).
 *   쿠키는 lib/previewAuth.ts의 HMAC 서명으로만 발급/검증한다 - 값을 임의로 넣어서는
 *   통과할 수 없다.
 * - 서명 쿠키가 유효하면 public 정적 버전, 아니면 CONTRIBUTE_ALLOWED_PATHS에 있는 경로만
 *   contribute 정적 버전으로 연결하고, 그 외 경로는 전부 "/"로 돌려보낸다.
 *
 * 실제 API 라우트(API_ROUTES)는 페이지가 아니므로 모드와 무관하게 항상 통과시킨다 - VIDEO
 * 등록의 SOOP 썸네일 자동 추출 같은 기능은 contribute 모드에서도 정상 동작해야 한다.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/")) {
    // 실제로 있는 API만 Next로 넘긴다. 없는 /api/* 경로(삭제된 /api/dev-preview, 봇 스캔 등)는
    // Next의 404 렌더링(100ms 이상 CPU)까지 가지 않도록 여기서 바로 404를 준다.
    if (API_ROUTES.has(pathname)) return NextResponse.next();
    return new NextResponse(null, { status: 404, headers: { "Cache-Control": "public, max-age=300" } });
  }

  // Cloudflare 배포에서는 실제로 존재하는 정적 파일(이미지/영상/음악/JS/CSS/폰트 등)을
  // Workers Static Assets가 Worker보다 먼저 응답하므로 여기까지 오지 않는다. 확장자가 있는
  // 경로나 /_next/* 가 여기 왔다는 건 없는 파일(봇 스캔, 이전 배포의 청크 등)이라는 뜻이라
  // 페이지 렌더링(약 70ms CPU) 없이 바로 404를 준다.
  // next dev는 proxy가 public/ 파일보다 먼저 실행되므로 개발 모드에서는 그대로 통과시킨다.
  if (hasFileExtension(pathname) || pathname.startsWith("/_next/")) {
    if (process.env.NODE_ENV !== "production") return NextResponse.next();
    return new NextResponse(null, { status: 404, headers: { "Cache-Control": "public, max-age=300" } });
  }

  const suppliedKey = request.nextUrl.searchParams.get(PREVIEW_QUERY_KEY);
  const signedCookieValue = isValidPreviewKey(suppliedKey) ? await createPreviewCookieValue() : null;

  if (signedCookieValue) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.searchParams.delete(PREVIEW_QUERY_KEY);

    const response = NextResponse.redirect(redirectUrl);
    response.cookies.set(PREVIEW_COOKIE_NAME, signedCookieValue, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: PREVIEW_COOKIE_MAX_AGE_SECONDS,
    });
    // 관리 버튼(삭제/수정) 표시용. 클라이언트가 읽어야 하므로 httpOnly가 아니다(보안 수단 아님).
    response.cookies.set(ADMIN_UI_COOKIE_NAME, "1", {
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: PREVIEW_COOKIE_MAX_AGE_SECONDS,
    });
    return response;
  }

  if (getBaseSiteMode() === "public") {
    return rewriteToMode(request, "public");
  }

  const hasPreviewCookie = await verifyPreviewCookieValue(request.cookies.get(PREVIEW_COOKIE_NAME)?.value);
  if (hasPreviewCookie) {
    return rewriteToMode(request, "public");
  }

  if (CONTRIBUTE_ALLOWED_PATHS.includes(pathname)) {
    return rewriteToMode(request, "contribute");
  }

  const redirectUrl = request.nextUrl.clone();
  redirectUrl.pathname = "/";
  redirectUrl.search = "";
  return NextResponse.redirect(redirectUrl);
}

/**
 * 방문자 URL은 그대로 두고 내부적으로만 src/app/[mode]/ 아래의 정적 버전으로 연결한다
 * (/letters -> /contribute/letters). 모든 경로에 접두사를 붙이므로 방문자가
 * /public/archive처럼 내부 경로를 직접 입력해도 /…/public/archive가 되어 열리지 않는다.
 *
 * 같은 URL이 쿠키에 따라 다른 버전을 돌려주므로, 공유 캐시가 public 버전을 다른
 * 방문자에게 재사용하지 않도록 private + Vary: Cookie를 붙인다.
 */
/** src/app/api/ 아래 실제 라우트 목록 - 새 API를 추가하면 여기에도 넣어야 한다. */
const API_ROUTES: ReadonlySet<string> = new Set(["/api/soop-thumbnail"]);

function hasFileExtension(pathname: string): boolean {
  return pathname.slice(pathname.lastIndexOf("/") + 1).includes(".");
}

function rewriteToMode(request: NextRequest, mode: SiteMode) {
  const url = request.nextUrl.clone();
  url.pathname = `/${mode}${request.nextUrl.pathname === "/" ? "" : request.nextUrl.pathname}`;

  const response = NextResponse.rewrite(url);
  response.headers.set("Cache-Control", "private, no-cache");
  response.headers.set("Vary", "Cookie");
  return response;
}

export const config = {
  // 모든 요청을 검사한다. 실제 정적 파일은 Static Assets가 먼저 응답해 Worker까지 오지 않고,
  // Worker까지 온 확장자 경로(없는 파일)는 위에서 렌더링 없이 404로 끝낸다.
  matcher: ["/:path*"],
};
