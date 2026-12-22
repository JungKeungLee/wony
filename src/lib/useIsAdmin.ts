import { useSyncExternalStore } from "react";
import { ADMIN_UI_COOKIE_NAME } from "@/lib/siteMode";

function subscribeNoop() {
  return () => {};
}

function readAdminCookie() {
  return document.cookie.split("; ").some((c) => c === `${ADMIN_UI_COOKIE_NAME}=1`);
}

/**
 * 삭제/수정 같은 관리 버튼을 그려도 되는지(관리자 표시 쿠키 보유 여부). 서버와 첫
 * 클라이언트 렌더에서는 false라 일반 방문자 마크업에는 관리 버튼이 아예 없다.
 * 화면 분기 전용이며 권한 검사가 아니다 - lib/siteMode.ts의 ADMIN_UI_COOKIE_NAME 설명 참고.
 */
export function useIsAdmin() {
  return useSyncExternalStore(subscribeNoop, readAdminCookie, () => false);
}
