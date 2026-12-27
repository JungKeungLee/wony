import type { NextRequest } from "next/server";
import { PREVIEW_COOKIE_NAME } from "@/lib/siteMode";
import { verifyPreviewCookieValue } from "@/lib/previewAuth";
import { getServerLaunchPhase } from "@/server/launchClock";

/**
 * 히든 페이지 마지막 "2026년 연말 결산 영상"의 YouTube 영상 ID - GET /api/year-end-video
 * - ID는 코드·공개 저장소·브라우저 번들에 넣지 않고 Cloudflare Secret(YEAR_END_VIDEO_ID)에만 둔다.
 * - 정식 공개 전에는 서명된 미리보기 쿠키가 있을 때만 알려 주고(없으면 404), 공개 후에는 누구에게나 알려 준다.
 * - ID가 아직 없거나 형식이 맞지 않으면 { id: null } - 화면은 영상 없이 기존처럼 HOME으로 간다.
 */
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

export async function GET(request: NextRequest) {
  const authorized =
    getServerLaunchPhase() === "public" ||
    (await verifyPreviewCookieValue(request.cookies.get(PREVIEW_COOKIE_NAME)?.value));
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie", "X-Robots-Tag": "noindex" };
  if (!authorized) return new Response(null, { status: 404, headers });
  const raw = (process.env.YEAR_END_VIDEO_ID ?? "").trim();
  return Response.json({ id: YOUTUBE_ID.test(raw) ? raw : null }, { headers });
}
