import type { NextRequest } from "next/server";
import { PREVIEW_COOKIE_NAME } from "@/lib/siteMode";
import { verifyPreviewCookieValue } from "@/lib/previewAuth";
import { getServerLaunchPhase } from "@/server/launchClock";
import { parseYouTubeId } from "@/server/youtubeId";

/**
 * 히든 페이지 마지막 "2026년 연말 결산 영상"의 YouTube 영상 ID - GET /api/year-end-video
 * - ID는 코드·공개 저장소·브라우저 번들에 넣지 않고 Cloudflare Secret(YEAR_END_VIDEO_ID)에만 둔다.
 * - 정식 공개 전에는 서명된 미리보기 쿠키가 있을 때만 알려 주고(없으면 404), 공개 후에는 누구에게나 알려 준다.
 * - 값은 영상 ID(11자) 또는 YouTube 주소(youtu.be/…, watch?v=…, shorts/…, embed/…, live/…) 그대로 넣어도 된다.
 *   바꿀 때: npx wrangler secret put YEAR_END_VIDEO_ID  (입력 프롬프트에 주소를 붙여 넣기 - 같은 코드로 새 버전이 바로 배포된다)
 * - 값이 없거나 알아볼 수 없으면 { id: null } - 화면은 영상 없이 기존처럼 HOME으로 간다.
 * - 첫 진입 인트로 영상은 별도 설정(INTRO_VIDEO_ID, app/api/intro-video)이다 - 이 값과 섞지 않는다.
 */
export async function GET(request: NextRequest) {
  const authorized =
    getServerLaunchPhase() === "public" ||
    (await verifyPreviewCookieValue(request.cookies.get(PREVIEW_COOKIE_NAME)?.value));
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie", "X-Robots-Tag": "noindex" };
  if (!authorized) return new Response(null, { status: 404, headers });
  return Response.json({ id: parseYouTubeId(process.env.YEAR_END_VIDEO_ID ?? "") }, { headers });
}
