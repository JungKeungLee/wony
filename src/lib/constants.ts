import type { FooterLink, NavItem } from "./types";
import { getBaseSiteMode } from "./siteMode";

export const NAV_ITEMS: NavItem[] = [
  { label: "HOME", href: "/" },
  { label: "TIMELINE", href: "/timeline" },
  { label: "ARCHIVE", href: "/archive" },
  { label: "STATISTICS", href: "/statistics" },
  { label: "LETTER", href: "/letters" },
  { label: "FAN ART", href: "/fan-art" },
  { label: "VIDEO", href: "/videos" },
  // CONCERT 임시 비활성화 - /concert 페이지 자체도 접근을 막아뒀다(siteMode.ts,
  // src/app/concert/page.tsx 참고). 다시 열 때 이 줄의 주석만 풀면 된다.
  // { label: "CONCERT", href: "/concert" },
];

export const INTRO_LINES: string[] = [
  "2026년에도",
  "많은 순간들이 있었습니다.",
  "웃었던 순간도 있었고",
  "아쉬웠던 순간도 있었습니다.",
  "그리고 그 모든 순간에",
  "워니가 있었습니다.",
];

/**
 * Hero 배경 이미지 경로. 값을 채우면 Hero가 next/image로 렌더링하고,
 * null이면 임시 그라디언트 배경을 사용한다.
 * (cloudflare 브랜치: 원본 main.png와 같은 해상도로 빌드 시 생성한 WebP - scripts/optimize-static-images.mjs)
 */
export const HERO_BACKGROUND_IMAGE: string | null = "/images/hero/main.webp";

/**
 * 배경 이미지에서 주요 피사체가 위치한 지점. PC/모바일에서 인물·풍경이
 * 잘리지 않도록 이미지 교체 시 이 값만 조정하면 된다. (CSS object-position 값)
 */
export const HERO_IMAGE_FOCAL_POINT = "center";

/**
 * 사이트 첫 진입 인트로 영상 경로('인트로 재생'을 누르면 소리와 함께 재생, 끝나면 메인).
 * 파일이 없거나 재생에 실패해도 메인으로 자연스럽게 넘어간다.
 * (cloudflare 브랜치: 새 인트로 원본(4K 3840x2160, 5분 20.9초, 627MB - 저장소 밖에 보관)을
 *  1280x720 / 30fps / AAC 스테레오 96kbps로 2-pass(평균 500kbps) 인코딩하고 faststart를
 *  적용한 파일 - 22.6MiB. Workers 정적 파일은 파일당 25MiB 제한이 있고 Range를 지원하지
 *  않아, 크기를 그 안에 맞추고 faststart로 앞부분만 받아도 재생이 시작되게 했다.
 *  파일 내용을 바꿀 때는 이름(-v3)도 바꿔 브라우저 캐시가 옛 파일을 쓰지 않게 한다.)
 */
export const INTRO_VIDEO_SRC = "/video/wony-intro-v3.mp4";

/**
 * 오프닝 스마트폰 단계의 HOME 화면 이미지(원본 phone-home.png와 같은 해상도로 빌드 시 생성한
 * WebP - scripts/optimize-static-images.mjs). 영상 단계에서 미리 받아두는 쪽과 PhoneIntro가
 * 같은 경로를 써야 중복 다운로드가 생기지 않으므로 이 상수 하나만 쓴다.
 */
export const PHONE_HOME_IMAGE_SRC = "/images/phone-home.webp";

/**
 * SURPRISE 페이지 맨 마지막(진짜 엔딩) 영상 경로. 실제 파일은
 * public/video/surprise-ending.mp4(INTRO_VIDEO_SRC와 같은 폴더)에 있다 - "videos"가
 * 아니라 "video" 단수형이니 착각하지 않는다. 파일이 없거나 재생에 실패해도 사이트
 * 동작에는 영향이 없다(그 구간을 그냥 넘어간다).
 * (cloudflare 브랜치: 원본 surprise-ending.mp4를 같은 1920x1080/30fps/20.3초, 오디오는 원본
 *  그대로 복사해 CRF 23으로 재인코딩하고 faststart를 적용한 파일 - 18.65MB -> 9.92MB.
 *  /surprise 진입 시점부터 미리 내려받는다(SurpriseEndingVideo). 내용을 바꿀 때는 이름도 바꾼다.)
 */
export const SURPRISE_ENDING_VIDEO_SRC = "/video/surprise-ending-v2.mp4";

/**
 * contribute(참여용 사전 공개) 모드의 참여 기간 표시 문구. 화면에는
 * "참여 기간 {start} ~ {end}"처럼 작게만 보여준다. 날짜가 바뀌면 이 두 값만
 * 바꾸면 된다.
 */
export const CONTRIBUTE_DEADLINE = {
  start: "2026.11.01",
  end: "2026.12.01",
};

/**
 * VIDEO 페이지의 "☆ 이 영상에 한 표" 버튼(성공 메시지, 투표 관련 안내 문구 등
 * 투표 UI 전체)을 보여줄지 여부.
 *
 * - contribute 모드(NEXT_PUBLIC_SITE_MODE=contribute): 사전 공개 기간 동안의
 *   참여 기능이라 기본적으로 켜진다.
 * - public 모드(NEXT_PUBLIC_SITE_MODE=public, 연말 정식 공개): 투표 기간이
 *   끝난 것으로 보고 항상 꺼진다. video_votes에 이미 쌓인 데이터는 지우지 않고
 *   그대로 두며(운영자가 BEST 선정에 계속 참고할 수 있도록), 화면에서 투표
 *   UI만 숨긴다.
 *
 * NEXT_PUBLIC_VIDEO_VOTING_ENABLED="false"로 두면 contribute 모드 중에도 수동으로
 * 끌 수 있다(둘 중 하나라도 꺼짐 조건이면 숨김).
 */
export const VIDEO_VOTING_ENABLED =
  getBaseSiteMode() === "contribute" && process.env.NEXT_PUBLIC_VIDEO_VOTING_ENABLED !== "false";

/**
 * 페이지별 배경음악 경로.
 * - DEFAULT_BGM_SRC: 일반 페이지(HOME/TIMELINE/ARCHIVE/STATISTICS/LETTER/FAN ART/VIDEO)
 * - SURPRISE_BGM_SRC: /surprise 전용
 */
export const DEFAULT_BGM_SRC = "/audio/Before_the_Snow_Melts.mp3";
export const SURPRISE_BGM_SRC = "/audio/decembers-quiet-turning.mp3";

/** 배경음악 기본 볼륨 (0~1). 두 트랙 모두 동일하게 적용된다. 사용자가 직접 조절하면 localStorage에 저장되어 이 값을 덮어쓴다. */
export const DEFAULT_BGM_VOLUME = 0.18;

/**
 * Footer에 노출할 공식/관련 채널 링크.
 * href가 아직 없으면 null로 두고, Footer는 이를 클릭 불가능한 placeholder로 표시한다.
 * 실제 주소가 정해지면 이 값만 채우면 된다.
 */
export const FOOTER_SOCIAL_LINKS: FooterLink[] = [
  { label: "FAN CAFE", href: "https://cafe.naver.com/nanwony" },
  { label: "SOOP", href: "https://www.sooplive.com/station/whiteone325" },
  { label: "YOUTUBE", href: "https://www.youtube.com/channel/UCrwytjkxPAjHKdM8h6kYQ8Q" },
];

/**
 * Footer 하단의 약관성 링크. 아직 실제 페이지는 없지만,
 * 나중에 해당 경로에 페이지만 추가하면 되도록 구조를 미리 잡아둔다.
 */
export const FOOTER_LEGAL_LINKS: FooterLink[] = [
  { label: "개인정보 처리 안내", href: "/privacy" },
  { label: "콘텐츠 삭제 요청", href: "/content-removal" },
];

/** 콘텐츠 삭제/수정 요청 등 문의를 받는 이메일. 나중에 이 값만 바꾸면 된다. */
export const CONTACT_EMAIL = "ahsjdkfl1042@gmail.com";
