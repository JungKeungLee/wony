/**
 * 정식 공개 일정(KST). 서버(proxy.ts, /api/launch-status)가 이 값과 서버 시각으로 단계를 정한다.
 * 브라우저 시각은 예고 화면 카운트다운 표시에만 쓰고, 접근 허용 여부에는 쓰지 않는다.
 *
 * - contribute: ~ 2026-12-28 23:59:59 - 기존 참여용 사전 공개 그대로
 * - locked:     2026-12-29 00:00:00 ~ 2026-12-31 19:59:59 - 일반 방문자는 공개 예고 화면만 본다
 * - public:     2026-12-31 20:00:00 ~ - 전체 사이트 공개(재배포 없이 자동 전환)
 */
export const LAUNCH_LOCK_START_MS = Date.parse("2026-12-29T00:00:00+09:00");
export const LAUNCH_OPEN_MS = Date.parse("2026-12-31T20:00:00+09:00");

/** 편지·팬아트·영상 등록과 투표 마감(이 시각까지 허용). 정식 공개 이후에도 다시 열리지 않는다(감상 전용). */
export const SUBMISSIONS_CLOSE_MS = Date.parse("2026-12-29T00:00:00+09:00") - 1; // 12-28 23:59:59.999

export type LaunchPhase = "contribute" | "locked" | "public";

export function getLaunchPhase(nowMs: number): LaunchPhase {
  if (nowMs >= LAUNCH_OPEN_MS) return "public";
  if (nowMs >= LAUNCH_LOCK_START_MS) return "locked";
  return "contribute";
}

/** 예고 화면이 공개 상태를 묻는 API 경로(proxy.ts가 단계와 무관하게 통과시킨다). */
export const LAUNCH_STATUS_PATH = "/api/launch-status";

export interface LaunchStatus {
  phase: LaunchPhase;
  /** 서버 시각(ms) - 예고 화면이 브라우저 시계 오차를 보정하는 데 쓴다. */
  now: number;
  openAt: number;
}
