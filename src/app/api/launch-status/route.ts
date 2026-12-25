import { LAUNCH_OPEN_MS, type LaunchStatus } from "@/lib/launchSchedule";
import { getServerLaunchPhase, getServerNow } from "@/server/launchClock";

/**
 * 공개 예고 화면이 묻는 공개 상태 - GET /api/launch-status
 * 서버 시각 기준 단계와 서버 시각을 돌려준다. DB를 읽지 않고, 어떤 캐시에도 남기지 않는다.
 */
export function GET() {
  const body: LaunchStatus = { phase: getServerLaunchPhase(), now: getServerNow(), openAt: LAUNCH_OPEN_MS };
  return Response.json(body, { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
