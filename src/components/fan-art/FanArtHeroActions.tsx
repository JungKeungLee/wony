"use client";

import Link from "next/link";
import { useSiteMode } from "@/context/SiteModeContext";
import FanArtStarButton from "./FanArtStarButton";
import SubmissionGate from "@/components/ui/SubmissionGate";

/**
 * 상단의 "모두의 별 보기"·"팬아트 보내기" 버튼. 정식 공개·미리보기 화면에서는 둘 다 숨긴다 -
 * 아래의 모자이크 별 자체가 감상 시작 버튼이다. 등록 기간 화면(contribute)은 기존 그대로.
 */
export default function FanArtHeroActions() {
  const { isPublicMode } = useSiteMode();
  if (isPublicMode) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
      <FanArtStarButton />
      <SubmissionGate>
        <Link
          href="/fan-art/write"
          className="border border-text-soft/40 px-8 py-3 text-sm tracking-[0.2em] text-text transition-colors hover:border-pink hover:text-pink"
        >
          [ 팬아트 보내기 ]
        </Link>
      </SubmissionGate>
    </div>
  );
}
