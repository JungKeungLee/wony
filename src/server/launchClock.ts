import { getLaunchPhase, type LaunchPhase } from "@/lib/launchSchedule";
import { getBaseSiteMode } from "@/lib/siteMode";

/**
 * 공개 일정 판단에 쓰는 서버 시각.
 *
 * 로컬 개발 서버(next dev)에서만 LAUNCH_TEST_START(ISO 시각)를 주면 서버가 그 시각에서 출발해
 * 실제 시간만큼 흘러가는 시계로 동작한다(차단 시작·공개 직전/직후 검증용). 운영 빌드
 * (NODE_ENV=production)에서는 이 값을 절대 읽지 않으므로 배포된 Worker는 항상 실제 시각을 쓴다.
 */
const testClock = globalThis as typeof globalThis & { __wonyLaunchTestBase?: { real: number; fake: number } };

export function getServerNow(): number {
  const real = Date.now();
  if (process.env.NODE_ENV === "production") return real;
  const start = process.env.LAUNCH_TEST_START;
  const fake = start ? Date.parse(start) : NaN;
  if (Number.isNaN(fake)) return real;
  if (!testClock.__wonyLaunchTestBase || testClock.__wonyLaunchTestBase.fake !== fake) {
    testClock.__wonyLaunchTestBase = { real, fake };
  }
  return fake + (real - testClock.__wonyLaunchTestBase.real);
}

/**
 * 배포 환경변수(NEXT_PUBLIC_SITE_MODE=public)가 아니어도 정식 공개 시각이 지나면 public 단계로 본다.
 * 환경변수가 public이면 시각과 무관하게 항상 public이다(기존 수동 전환 방식도 그대로 동작).
 */
export function getServerLaunchPhase(): LaunchPhase {
  if (getBaseSiteMode() === "public") return "public";
  return getLaunchPhase(getServerNow());
}
