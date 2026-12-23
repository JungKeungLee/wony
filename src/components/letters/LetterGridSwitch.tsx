"use client";

import { useSiteMode } from "@/context/SiteModeContext";
import LetterGrid from "./LetterGrid";
import LetterGridLegacy from "./LetterGridLegacy";

/**
 * 편지 열람 화면 선택.
 * - 정식 공개 화면(isPublicMode): 새 4.5초 연출(금빛 폭발 -> 편지 전부 화면 밖 -> 복귀)과 새 편지 디자인.
 *   사전 공개 기간의 제작자 미리보기(유효한 미리보기 쿠키)와 12/31 정식 공개 이후의 모든 방문자가 여기에 해당한다.
 * - 사전 공개 모드 일반 방문자: 기존 운영 연출과 기존 디자인(…Legacy 컴포넌트)을 그대로 보여준다.
 * 편지 목록 조회·열람 권한은 두 화면이 같은 코드(fetchApprovedLetters)를 쓴다.
 */
export default function LetterGridSwitch() {
  const { isPublicMode } = useSiteMode();
  return isPublicMode ? <LetterGrid /> : <LetterGridLegacy />;
}
