import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_UI_COOKIE_NAME,
  CONTRIBUTE_ALLOWED_PATHS,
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
import { isKnownApiPath } from "@/lib/apiPaths";
import { getServerLaunchPhase } from "@/server/launchClock";
import { isValidAdminKey, setAdminSession } from "@/server/adminAuth";
import { clientIp } from "@/server/http";
import { assertLoginNotLocked, clearLoginFailures, enforceRateLimit, recordLoginFailure } from "@/server/rateLimit";

/** 운영자 전용 링크의 query parameter 이름(?operator=관리자 키). */
const OPERATOR_QUERY_KEY = "operator";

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
 * 실제 API 라우트(lib/apiPaths.ts 목록)는 페이지가 아니므로 모드와 무관하게 항상 통과시킨다 - 방문자
 * 등록(/api/submit/*)과 관리자 API(/api/admin/*)는 contribute 모드에서도 정상 동작해야 한다.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/")) {
    // 실제로 있는 API만 Next로 넘긴다. 없는 /api/* 경로(삭제된 /api/dev-preview, 봇 스캔 등)는
    // Next의 404 렌더링(100ms 이상 CPU)까지 가지 않도록 여기서 바로 404를 준다.
    if (!isKnownApiPath(pathname)) {
      return new NextResponse(null, { status: 404, headers: { "Cache-Control": "public, max-age=300" } });
    }
    // 등록 마감(12-28 23:59:59) 뒤 공개 예고 기간(locked)에는 방문자 등록 API를 서명된 미리보기 쿠키
    // 보유자에게만 열고, 정식 공개 이후에는 감상 전용이라 모두 거부한다.
    // 관리자 API(/api/admin/*)는 기존 관리자 인증을 그대로 쓰고, 공개 상태 API는 항상 연다.
    if (pathname.startsWith("/api/submit/")) {
      const phase = getServerLaunchPhase();
      // 편지만은 정식 공개 이후에도 모든 방문자에게 다시 연다(팬아트·영상은 계속 마감).
      const isLetter = pathname === "/api/submit/letter";
      const closed =
        (phase === "public" && !isLetter) ||
        (phase === "locked" && !(await verifyPreviewCookieValue(request.cookies.get(PREVIEW_COOKIE_NAME)?.value)));
      if (closed) {
        return NextResponse.json(
          { error: "submissions-closed", message: "등록이 마감되었습니다." },
          { status: 403, headers: { "Cache-Control": "private, no-store" } }
        );
      }
    }
    return NextResponse.next();
  }

  if (isEndingVideoPath(pathname) || isPeopleImagePath(pathname)) {
    return serveEndingVideo(request);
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

  // 운영자 전용 링크: 미리보기와 관리자 로그인을 한 번에 처리한다(별도 /admin 로그인 없이 기존 관리 기능 사용).
  if (request.nextUrl.searchParams.has(OPERATOR_QUERY_KEY)) {
    return handleOperatorLink(request);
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

  // 단계는 서버 시각으로만 정한다(브라우저 시계를 바꿔도 영향 없음). 환경변수가 public이면 항상 public.
  const phase = getServerLaunchPhase();
  if (phase === "public") {
    // 정식 공개 이후 팬아트·영상 등록 화면은 목록 화면으로 돌려보낸다(편지 쓰기는 연다).
    if (CLOSED_WRITE_PATHS.has(pathname)) {
      const listUrl = request.nextUrl.clone();
      listUrl.pathname = pathname.slice(0, -"/write".length);
      listUrl.search = "";
      return NextResponse.redirect(listUrl);
    }
    return rewriteToMode(request, "public");
  }

  const hasPreviewCookie = await verifyPreviewCookieValue(request.cookies.get(PREVIEW_COOKIE_NAME)?.value);
  if (hasPreviewCookie) {
    return rewriteToMode(request, "public");
  }

  // 공개 예고 기간: 일반 방문자는 어떤 경로로 들어와도 URL은 그대로 두고 예고 화면만 받는다.
  if (phase === "locked") {
    return rewriteToLaunchTeaser(request);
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
 * 운영자 전용 링크(?operator=관리자 키). /admin 로그인과 같은 검증(ADMIN_KEY 해시 비교, IP별 횟수 제한,
 * 15분 5회 실패 잠금)을 서버에서 거친 뒤에만 기존 관리자 서명 쿠키(wony_admin, HttpOnly·Strict·12시간)와
 * 전체 미리보기 쿠키를 함께 발급한다. 키가 틀리면 쿠키 없이 일반 방문자와 같은 화면으로 보낸다.
 * 어느 경우든 키는 주소에서 지워 기록·공유에 남지 않게 한다. 미리보기 링크(?previewFull=)에는 관리자 권한이 없다.
 */
async function handleOperatorLink(request: NextRequest): Promise<NextResponse> {
  const redirectUrl = request.nextUrl.clone();
  const suppliedKey = redirectUrl.searchParams.get(OPERATOR_QUERY_KEY);
  redirectUrl.searchParams.delete(OPERATOR_QUERY_KEY);
  const response = NextResponse.redirect(redirectUrl);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");

  const ip = clientIp(request);
  try {
    assertLoginNotLocked(ip);
    await enforceRateLimit("login", ip);
    if (!(await isValidAdminKey(suppliedKey))) {
      recordLoginFailure(ip);
      return response;
    }
  } catch {
    return response; // 잠금·횟수 제한·설정 누락 - 권한 없이 진행
  }
  clearLoginFailures(ip);

  const previewValue = await createPreviewCookieValue();
  if (previewValue) {
    response.cookies.set(PREVIEW_COOKIE_NAME, previewValue, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: PREVIEW_COOKIE_MAX_AGE_SECONDS,
    });
  }
  // 관리자 서명 쿠키 + 관리 화면 표시 쿠키(기존 /admin 로그인과 같은 함수, 12시간).
  await setAdminSession(response);
  return response;
}

/**
 * 방문자 URL은 그대로 두고 내부적으로만 src/app/[mode]/ 아래의 정적 버전으로 연결한다
 * (/letters -> /contribute/letters). 모든 경로에 접두사를 붙이므로 방문자가
 * /public/archive처럼 내부 경로를 직접 입력해도 /…/public/archive가 되어 열리지 않는다.
 *
 * 같은 URL이 쿠키에 따라 다른 버전을 돌려주므로, 공유 캐시가 public 버전을 다른
 * 방문자에게 재사용하지 않도록 private + Vary: Cookie를 붙인다.
 */
function hasFileExtension(pathname: string): boolean {
  return pathname.slice(pathname.lastIndexOf("/") + 1).includes(".");
}

/**
 * 엔딩 영상(public/video/surprise-ending*.mp4)은 정식 공개 전까지 서명된 미리보기 쿠키가 있는
 * 요청에만 내보낸다. wrangler.jsonc의 assets.run_worker_first에 같은 경로를 넣어 두어서, 정적
 * 파일이 Worker보다 먼저 응답하지 않고 항상 여기를 거친다.
 * - 권한 없음(사전 공개 + 유효한 서명 쿠키 없음): GET/HEAD/Range 모두 404. 공유 캐시에 남지 않게 no-store.
 * - 권한 있음: Workers Static Assets(env.ASSETS)에서 그대로 읽어 Range(206)·HEAD·ETag를 유지한다.
 *   사전 공개 기간에는 인증된 응답이 공유 캐시로 새지 않도록 private + Vary: Cookie로 바꾼다.
 * - 정식 공개 모드: 인증 없이 기존 정적 응답 그대로.
 * next dev에서는 ASSETS가 없으므로 인증 검사만 하고 public/ 파일 제공은 Next에 맡긴다.
 */
const ENDING_VIDEO_PREFIX = "/video/surprise-ending";

function isEndingVideoPath(pathname: string): boolean {
  return pathname.startsWith(ENDING_VIDEO_PREFIX);
}

/** 히든 페이지 인물 이미지도 엔딩 영상과 같은 규칙(정식 공개 전에는 미리보기 쿠키가 있어야 응답)을 따른다. */
const PEOPLE_IMAGE_PREFIX = "/images/people/";

function isPeopleImagePath(pathname: string): boolean {
  return pathname.startsWith(PEOPLE_IMAGE_PREFIX);
}

async function serveEndingVideo(request: NextRequest): Promise<Response> {
  const isPublic = getServerLaunchPhase() === "public";
  const authorized =
    isPublic || (await verifyPreviewCookieValue(request.cookies.get(PREVIEW_COOKIE_NAME)?.value));

  if (!authorized || (request.method !== "GET" && request.method !== "HEAD")) {
    return new NextResponse(null, {
      status: 404,
      headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
    });
  }

  if (process.env.NODE_ENV !== "production") return NextResponse.next();

  const { env } = await getCloudflareContext({ async: true });
  const assets = (env as { ASSETS?: { fetch: typeof fetch } }).ASSETS;
  if (!assets) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

  const headers = new Headers();
  for (const name of ["range", "if-none-match", "if-modified-since", "if-range"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const assetResponse = await assets.fetch(new URL(request.nextUrl.pathname, "https://assets.local"), {
    method: request.method,
    headers,
  });

  const responseHeaders = new Headers(assetResponse.headers);
  if (!isPublic) {
    responseHeaders.set(
      "Cache-Control",
      isPeopleImagePath(request.nextUrl.pathname) ? "private, max-age=86400" : "private, max-age=0, must-revalidate"
    );
    responseHeaders.set("Vary", "Cookie");
  }
  return new Response(request.method === "HEAD" ? null : assetResponse.body, {
    status: assetResponse.status,
    headers: responseHeaders,
  });
}

function rewriteToMode(request: NextRequest, mode: SiteMode) {
  const url = request.nextUrl.clone();
  url.pathname = `/${mode}${request.nextUrl.pathname === "/" ? "" : request.nextUrl.pathname}`;

  const response = NextResponse.rewrite(url);
  response.headers.set("Cache-Control", "private, no-cache");
  response.headers.set("Vary", "Cookie");
  return response;
}

/**
 * 공개 예고 화면(src/app/launch-teaser, 별도 루트 레이아웃)으로 내부 연결한다. /launch-teaser를
 * 직접 입력해도 위 규칙에 따라 /contribute|public 접두사가 붙으므로 따로 열리지 않는다.
 * 공개 시각이 지나면 같은 URL이 곧바로 실제 페이지가 되어야 하므로 어떤 캐시에도 남기지 않는다.
 */
function rewriteToLaunchTeaser(request: NextRequest) {
  const response = NextResponse.rewrite(new URL(LAUNCH_TEASER_PATH, request.url));
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Vary", "Cookie");
  response.headers.set("X-Robots-Tag", "noindex");
  return response;
}

const LAUNCH_TEASER_PATH = "/launch-teaser";

/** 정식 공개 이후 닫히는 방문자 등록 화면. 편지 쓰기(/letters/write)는 공개 이후에도 연다. */
const CLOSED_WRITE_PATHS: ReadonlySet<string> = new Set(["/fan-art/write", "/videos/write"]);

export const config = {
  // 모든 요청을 검사한다. 실제 정적 파일은 Static Assets가 먼저 응답해 Worker까지 오지 않고,
  // Worker까지 온 확장자 경로(없는 파일)는 위에서 렌더링 없이 404로 끝낸다.
  matcher: ["/:path*"],
};
