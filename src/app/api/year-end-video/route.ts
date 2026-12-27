import type { NextRequest } from "next/server";
import { PREVIEW_COOKIE_NAME } from "@/lib/siteMode";
import { verifyPreviewCookieValue } from "@/lib/previewAuth";
import { getServerLaunchPhase } from "@/server/launchClock";

/**
 * 히든 페이지 마지막 "2026년 연말 결산 영상"의 YouTube 영상 ID - GET /api/year-end-video
 * - ID는 코드·공개 저장소·브라우저 번들에 넣지 않고 Cloudflare Secret(YEAR_END_VIDEO_ID)에만 둔다.
 * - 정식 공개 전에는 서명된 미리보기 쿠키가 있을 때만 알려 주고(없으면 404), 공개 후에는 누구에게나 알려 준다.
 * - 값은 영상 ID(11자) 또는 YouTube 주소(youtu.be/…, watch?v=…, shorts/…, embed/…, live/…) 그대로 넣어도 된다.
 *   바꿀 때: npx wrangler secret put YEAR_END_VIDEO_ID  (입력 프롬프트에 주소를 붙여 넣기 - 같은 코드로 새 버전이 바로 배포된다)
 * - 값이 없거나 알아볼 수 없으면 { id: null } - 화면은 영상 없이 기존처럼 HOME으로 간다.
 */
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

function parseYouTubeId(value: string): string | null {
  const v = value.trim();
  if (YOUTUBE_ID.test(v)) return v;
  try {
    const url = new URL(v);
    const host = url.hostname.replace(/^(www|m|music)\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = url.searchParams.get("v") ?? url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/)?.[1] ?? null;
    }
    return id && YOUTUBE_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const authorized =
    getServerLaunchPhase() === "public" ||
    (await verifyPreviewCookieValue(request.cookies.get(PREVIEW_COOKIE_NAME)?.value));
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie", "X-Robots-Tag": "noindex" };
  if (!authorized) return new Response(null, { status: 404, headers });
  return Response.json({ id: parseYouTubeId(process.env.YEAR_END_VIDEO_ID ?? "") }, { headers });
}
