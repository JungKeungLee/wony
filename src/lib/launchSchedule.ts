/**
 * 정식 공개 일정(KST). 서버(proxy.ts, /api/launch-status)가 이 값과 서버 시각으로 단계를 정한다.
 * 브라우저 시각은 예고 화면 카운트다운 표시에만 쓰고, 접근 허용 여부에는 쓰지 않는다.
 *
 * - contribute: ~ 2026-12-26 23:59:59 - 기존 참여용 사전 공개(종료)
 * - locked:     2026-12-27 00:00:00 ~ 2026-12-30 19:14:59 - 일반 방문자는 공개 예고 화면만 본다
 *               (12/27 요청으로 원래 12/29 00:00이던 차단을 "배포 즉시"로 앞당겼다 - 이미 지난 시각이라 배포 순간부터 적용)
 * - public:     2026-12-30 19:15:00 ~ - 전체 사이트 공개(재배포 없이 자동 전환, 12/29 요청 20:00 → 19:00, 12/30 요청 19:00 → 19:30 → 19:15)
 */
export const LAUNCH_LOCK_START_MS = Date.parse("2026-12-27T00:00:00+09:00");
export const LAUNCH_OPEN_MS = Date.parse("2026-12-30T19:15:00+09:00");

/** 편지·팬아트·영상 등록과 투표 마감(이 시각까지 허용). 정식 공개 이후 편지만 다시 열고 팬아트·영상·투표는 닫힌 채 유지한다. */
export const SUBMISSIONS_CLOSE_MS = LAUNCH_LOCK_START_MS - 1; // 접근 차단과 동시에 마감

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
