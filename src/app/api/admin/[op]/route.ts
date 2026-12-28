import { ADMIN_OPS, type AdminOp } from "@/lib/apiPaths";
import {
  clearAdminSession,
  isAdminRequest,
  isValidAdminKey,
  redeemOperatorToken,
  requireAdmin,
  setAdminSession,
  setOperatorSession,
} from "@/server/adminAuth";
import { PREVIEW_COOKIE_NAME } from "@/lib/siteMode";
import { createPreviewCookieValue, PREVIEW_COOKIE_MAX_AGE_SECONDS } from "@/lib/previewAuth";
import { ADMIN_WRITE_HANDLERS } from "@/server/adminOps";
import { ApiError, assertSameOrigin, clientIp, errorResponse, jsonResponse, readJson } from "@/server/http";
import {
  assertLoginNotLocked,
  clearLoginFailures,
  enforceRateLimit,
  recordLoginFailure,
} from "@/server/rateLimit";
import { assertNoNonProdWrite } from "@/server/supabaseAdmin";

/**
 * 관리자 서버 API - /api/admin/{op}
 * - session(GET): 로그인 상태만 알려준다.
 * - login / logout(POST): 관리자 키 확인 후 서명 쿠키 발급 / 삭제. 로그인은 IP별 횟수 제한 + 실패 누적 잠금.
 * - 그 밖의 작업(POST): 같은 사이트에서 온 요청 + 유효한 관리자 서명 쿠키가 있을 때만 서버 키로 DB에 쓴다.
 */

function opOf(value: string): AdminOp {
  if (!(ADMIN_OPS as readonly string[]).includes(value)) throw new ApiError(404, "not-found", "없는 요청입니다.");
  return value as AdminOp;
}

export async function GET(request: Request, ctx: RouteContext<"/api/admin/[op]">) {
  try {
    const op = opOf((await ctx.params).op);
    if (op !== "session") throw new ApiError(405, "method-not-allowed", "허용되지 않은 요청입니다.");
    return jsonResponse({ admin: await isAdminRequest(request) });
  } catch (err) {
    return errorResponse(err, "admin session");
  }
}

export async function POST(request: Request, ctx: RouteContext<"/api/admin/[op]">) {
  let op: AdminOp | "unknown" = "unknown";
  try {
    op = opOf((await ctx.params).op);
    assertSameOrigin(request);
    const ip = clientIp(request);

    if (op === "login") {
      assertLoginNotLocked(ip);
      await enforceRateLimit("login", ip);
      const { key } = await readJson(request, 2048);
      if (!(await isValidAdminKey(key))) {
        recordLoginFailure(ip);
        throw new ApiError(401, "invalid-key", "관리자 키가 올바르지 않습니다.");
      }
      clearLoginFailures(ip);
      const response = jsonResponse({ admin: true });
      await setAdminSession(response);
      return response;
    }

    // 운영자 전용 링크 교환 - 토큰은 본문으로만 받고 기록하지 않는다. 틀린 토큰은 로그인과 같은 15분 5회 실패 잠금,
    // 횟수 제한은 같은 장소(같은 IP)에서 여러 사람이 함께 열 수 있도록 관리자 작업과 같은 기준(무작위 256비트 토큰).
    if (op === "operator-redeem") {
      assertLoginNotLocked(ip);
      await enforceRateLimit("admin", ip);
      const { token } = await readJson(request, 1024);
      const redeemed = await redeemOperatorToken(token);
      if (!redeemed) {
        recordLoginFailure(ip);
        throw new ApiError(401, "invalid-operator-link", "만료되었거나 사용할 수 없는 링크입니다.");
      }
      clearLoginFailures(ip);
      const response = jsonResponse({ admin: true });
      await setOperatorSession(response, redeemed.hash, redeemed.exp);
      const preview = await createPreviewCookieValue();
      if (preview) {
        response.cookies.set(PREVIEW_COOKIE_NAME, preview, {
          httpOnly: true,
          secure: true,
          sameSite: "lax",
          path: "/",
          maxAge: PREVIEW_COOKIE_MAX_AGE_SECONDS,
        });
      }
      return response;
    }

    if (op === "logout") {
      const response = jsonResponse({ admin: false });
      clearAdminSession(response);
      return response;
    }

    const handler = ADMIN_WRITE_HANDLERS[op];
    if (!handler) throw new ApiError(405, "method-not-allowed", "허용되지 않은 요청입니다.");
    assertNoNonProdWrite(request); // 운영 주소가 아니면(로컬·미리보기·테스트 도메인) 운영 DB 쓰기를 거부한다
    await requireAdmin(request);
    await enforceRateLimit("admin", ip);
    return jsonResponse(await handler(request));
  } catch (err) {
    return errorResponse(err, `admin ${op}`);
  }
}
