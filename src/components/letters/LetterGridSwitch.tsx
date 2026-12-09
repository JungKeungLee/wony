"use client";

import { useSiteMode } from "@/context/SiteModeContext";
import LetterGrid from "./LetterGrid";
import LetterGridLegacy from "./LetterGridLegacy";

/**
 * 편지 열람 화면의 봉투 연출 선택. 새 4.5초 연출(금빛 폭발 -> 편지 전부 화면 밖 -> 복귀)은
 * 유효한 미리보기 쿠키로 들어온 경우(isPreview)에만 보여주고, 그 외 방문자에게는 기존 운영 연출을 보여준다.
 * 편지 목록 조회·열람 권한·상세 화면은 두 연출이 같은 코드(fetchApprovedLetters, LetterCard, LetterModal)를 쓴다.
 */
export default function LetterGridSwitch() {
  const { isPreview } = useSiteMode();
  return isPreview ? <LetterGrid /> : <LetterGridLegacy />;
}
