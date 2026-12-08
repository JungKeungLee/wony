"use client";

import HomeExperience from "@/components/home/HomeExperience";
import ContributeHome from "@/components/contribute/ContributeHome";
import { useSiteMode } from "@/context/SiteModeContext";

/**
 * 사전 공개(contribute) 모드에서는 참여 안내 홈을, 정식 공개 모드와 전체 미리보기에서는
 * 인트로 없이 곧바로 메인(HomeExperience)을 보여준다.
 */
export default function Home() {
  const { isContributeMode } = useSiteMode();
  if (isContributeMode) return <ContributeHome />;
  return <HomeExperience />;
}
