import type { NextRequest } from "next/server";
import { PREVIEW_COOKIE_NAME } from "@/lib/siteMode";
import { verifyPreviewCookieValue } from "@/lib/previewAuth";
import { getServerLaunchPhase } from "@/server/launchClock";
import { parseYouTubeId } from "@/server/youtubeId";

/**
 * 팬사이트 첫 진입 인트로 영상(시상식 → 수상 → 귀가 → 휴대폰 → 하이라이트)의 YouTube 영상 ID - GET /api/intro-video
 * - 히든 페이지 마지막 연말 결산 영상(YEAR_END_VIDEO_ID, app/api/year-end-video)과는 따로 관리한다.
 * - ID는 코드·공개 저장소·브라우저 번들에 넣지 않고 Cloudflare Secret(INTRO_VIDEO_ID)에만 둔다(로컬은 .dev.vars / .env.local).
 * - 정식 공개 전에는 서명된 미리보기 쿠키가 있을 때만 알려 주고(없으면 404), 공개 후에는 누구에게나 알려 준다.
 * - 값은 영상 ID(11자) 또는 YouTube 주소 그대로 넣어도 된다. 넣을 때: npx wrangler secret put INTRO_VIDEO_ID
 * - 값이 없거나 알아볼 수 없으면 { id: null } - 화면은 영상 없이 기존처럼 별 인트로(MainStarIntro)로 바로 간다.
 */
export async function GET(request: NextRequest) {
  const authorized =
    getServerLaunchPhase() === "public" ||
    (await verifyPreviewCookieValue(request.cookies.get(PREVIEW_COOKIE_NAME)?.value));
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie", "X-Robots-Tag": "noindex" };
  if (!authorized) return new Response(null, { status: 404, headers });
  return Response.json({ id: parseYouTubeId(process.env.INTRO_VIDEO_ID ?? "") }, { headers });
}
