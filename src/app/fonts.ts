import { Noto_Sans_KR, Nanum_Myeongjo, Playfair_Display } from "next/font/google";

/** 사이트 공통 글꼴. 본 사이트 루트 레이아웃([mode])과 공개 예고 화면 루트 레이아웃이 함께 쓴다. */
export const notoSansKr = Noto_Sans_KR({
  variable: "--font-noto-sans-kr",
  subsets: ["latin"],
  weight: ["300", "400", "500", "700"],
});

export const nanumMyeongjo = Nanum_Myeongjo({
  variable: "--font-nanum-myeongjo",
  subsets: ["latin"],
  weight: ["400", "700", "800"],
  // next/font가 700/800 굵기의 한글 글자 범위 파일 184개(약 2.85MB)를 전부 <link rel="preload">로
  // 넣어, 화면에 쓰이지 않아도 첫 방문마다 내려받고 있었다. preload만 끄면 글꼴·굵기는 그대로이고
  // 브라우저가 실제 화면에 나오는 글자 범위만 필요할 때 받는다(font-display: swap 유지).
  preload: false,
});

export const playfairDisplay = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
});
