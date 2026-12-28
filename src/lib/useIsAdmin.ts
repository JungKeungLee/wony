import { useSyncExternalStore } from "react";
import { ADMIN_EDIT_COOKIE_NAME } from "@/lib/siteMode";

function subscribeNoop() {
  return () => {};
}

function readAdminCookie() {
  return document.cookie.split("; ").some((c) => c === `${ADMIN_EDIT_COOKIE_NAME}=1`);
}

/**
 * 삭제/수정 같은 관리 버튼을 그려도 되는지(/admin 로그인 때 심는 표시 쿠키 보유 여부 - 미리보기 링크만으로는 보이지 않는다). 서버와 첫
 * 클라이언트 렌더에서는 false라 일반 방문자 마크업에는 관리 버튼이 아예 없다.
 * 화면 분기 전용이며 권한 검사가 아니다 - lib/siteMode.ts의 ADMIN_EDIT_COOKIE_NAME 설명 참고.
 */
export function useIsAdmin() {
  return useSyncExternalStore(subscribeNoop, readAdminCookie, () => false);
}

/**
 * 사이트 안의 수정/삭제 기능 스위치. 정식 공개 전 비로그인 사용자의 수정·삭제 권한을 DB(RLS/권한)에서
 * 막고, 관리자 수정·삭제는 Supabase 대시보드에서 하기로 해 꺼 두었다(supabase/lockdown_public_write.sql).
 * 켜더라도 DB가 거부하므로 관리자에게도 보여주지 않는다. 등록(추가)은 관리자 화면에서 계속 쓴다.
 */
export const SITE_EDIT_DELETE_ENABLED = false;
