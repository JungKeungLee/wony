import { SUBMIT_KINDS, type SubmitKind } from "@/lib/apiPaths";
import { ApiError, assertSameOrigin, errorResponse, jsonResponse } from "@/server/http";
import { submitFanArt, submitLetter, submitVideo } from "@/server/submitHandlers";
import { assertNoLocalProdWrite } from "@/server/supabaseAdmin";

/**
 * 방문자 등록 API - /api/submit/{letter | fan-art | video}
 * 같은 사이트에서 온 요청 + Turnstile 확인 + 방문자별 횟수 제한을 거친 뒤 서버 키로 저장한다.
 */

const HANDLERS: Record<SubmitKind, (request: Request) => Promise<unknown>> = {
  letter: submitLetter,
  "fan-art": submitFanArt,
  video: submitVideo,
};

export async function POST(request: Request, ctx: RouteContext<"/api/submit/[kind]">) {
  let kind = "unknown";
  try {
    kind = (await ctx.params).kind;
    if (!(SUBMIT_KINDS as readonly string[]).includes(kind)) throw new ApiError(404, "not-found", "없는 요청입니다.");
    assertSameOrigin(request);
    assertNoLocalProdWrite(request);
    return jsonResponse(await HANDLERS[kind as SubmitKind](request));
  } catch (err) {
    return errorResponse(err, `submit ${kind}`);
  }
}
