import type { Metadata, Viewport } from "next";
import { nanumMyeongjo, notoSansKr, playfairDisplay } from "../fonts";
import "../globals.css";

/**
 * 공개 예고 화면 전용 루트 레이아웃. 본 사이트 레이아웃([mode])의 메뉴·푸터·배경음악·별 수집
 * 기능을 전혀 싣지 않는다. 방문자는 이 경로를 직접 열 수 없고, proxy.ts가 공개 예고 기간(locked)에
 * 일반 방문자의 모든 페이지 요청을 내부적으로 여기로 연결한다.
 */
export const metadata: Metadata = {
  title: "WONY 2026 | 2026.12.31 PM 08:00",
  description: "워니와 워냥이들이 함께한 2026년의 소중한 기억. 2026.12.31 PM 08:00 공개.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#05070f",
};

export default function LaunchTeaserLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="ko"
      className={`${notoSansKr.variable} ${nanumMyeongjo.variable} ${playfairDisplay.variable} h-full antialiased`}
    >
      <body className="min-h-full overflow-x-hidden bg-[#05070f] text-text">{children}</body>
    </html>
  );
}
