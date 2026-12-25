import LaunchTeaser from "@/components/launch/LaunchTeaser";

/** 공개 예고 화면(정적 생성). 공개 여부는 proxy.ts가 서버 시각으로 정하고, 화면은 카운트다운만 한다. */
export default function LaunchTeaserPage() {
  return <LaunchTeaser />;
}
