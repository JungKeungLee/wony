import { useSyncExternalStore } from "react";
import { ADMIN_UI_COOKIE_NAME } from "@/lib/siteMode";
import { LAUNCH_OPEN_MS, SUBMISSIONS_CLOSE_MS } from "@/lib/launchSchedule";
import { isVideoVoteClosed } from "@/lib/constants";

function subscribeNoop() {
  return () => {};
}

function hasAdminUiCookie() {
  return document.cookie.split("; ").some((c) => c === `${ADMIN_UI_COOKIE_NAME}=1`);
}

/**
 * 등록 버튼(편지 쓰기·팬아트 보내기·영상 남기기)을 보여줄지. 화면 표시 전용이고 실제 거부는
 * proxy.ts가 서버 시각으로 한다. 마감(12-28 23:59:59) 전에는 모두, 그 뒤에는 정식 공개 전까지
 * 미리보기(관리자 표시 쿠키) 보유자만, 정식 공개 이후에는 아무도 보지 않는다(감상 전용).
 * 서버·첫 렌더는 "닫힘"으로 그려 공개 이후 버튼이 잠깐 보였다 사라지지 않게 한다.
 */
function readSubmissionsOpen() {
  const now = Date.now();
  return now <= SUBMISSIONS_CLOSE_MS || (now < LAUNCH_OPEN_MS && hasAdminUiCookie());
}

export function useSubmissionsOpen() {
  return useSyncExternalStore(subscribeNoop, readSubmissionsOpen, () => false);
}

/** 편지 쓰기 버튼 - 위 규칙에 더해 정식 공개 이후에도 모두에게 보인다(실제 허용은 proxy.ts). */
function readLetterSubmissionsOpen() {
  return readSubmissionsOpen() || Date.now() >= LAUNCH_OPEN_MS;
}

export function useLetterSubmissionsOpen() {
  return useSyncExternalStore(subscribeNoop, readLetterSubmissionsOpen, () => false);
}

/** 투표 마감 여부(화면 안내 문구용). 서버·첫 렌더는 "마감"으로 그린다. */
export function useVoteClosed() {
  return useSyncExternalStore(subscribeNoop, () => isVideoVoteClosed(), () => true);
}

/**
 * BEST VIDEO 순위를 보여줄지. AWARDS_TEST_MODE가 켜져 있으면 임의 3개가 순위 자리에 들어가므로
 * 관리자 표시 쿠키(미리보기·관리자 로그인) 보유자에게만 보여준다 - 리허설은 그대로 가능하고,
 * 일반 방문자에게는 임의 순위가 나가지 않는다. 실제 순위로 바꾸면(false) 모두에게 보인다.
 */
export function useAwardRanksVisible(testMode: boolean) {
  const isAdmin = useSyncExternalStore(subscribeNoop, hasAdminUiCookie, () => false);
  return !testMode || isAdmin;
}
