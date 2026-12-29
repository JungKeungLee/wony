import type { FooterLink, NavItem } from "./types";
import { getBaseSiteMode } from "./siteMode";
import { SUBMISSIONS_CLOSE_MS } from "./launchSchedule";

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
 * SURPRISE 페이지 맨 마지막(진짜 엔딩) 영상 경로. 실제 파일은
 * public/video/surprise-ending.mp4에 있다 - "videos"가
 * 아니라 "video" 단수형이니 착각하지 않는다. 파일이 없거나 재생에 실패해도 사이트
 * 동작에는 영향이 없다(그 구간을 그냥 넘어간다).
 * (cloudflare 브랜치: 새 마무리 영상(1920x1080/30fps/39.1초, 68.0MB)을 같은 해상도·프레임으로,
 *  오디오는 원본 그대로 복사해 CRF 23으로 재인코딩하고 faststart를 적용한 파일 - 8.42MB(VMAF 평균 95).
 *  /surprise 진입 시점부터 미리 내려받는다(SurpriseEndingVideo). 내용을 바꿀 때는 이름도 바꾼다.)
 */
export const SURPRISE_ENDING_VIDEO_SRC = "/video/surprise-ending-v3.mp4";
/**
 * 같은 엔딩 영상(v3)을 재인코딩 없이 조각(fragmented MP4, 약 1초 단위)으로만 다시 담은 파일 - 화면·소리 데이터는
 * v3와 같다. MediaSource를 지원하는 브라우저는 이 파일을 한 번만 받으면서 받은 만큼 바로 영상에 넣어 두어,
 * 재생 시점에 다 못 받았더라도 같은 영상을 처음부터 다시 받지 않고 이어서 재생한다(SurpriseEndingVideo).
 * MediaSource가 없는 브라우저(iPhone Safari 등)는 기존대로 v3를 쓴다.
 */
export const SURPRISE_ENDING_VIDEO_STREAM_SRC = "/video/surprise-ending-v4.mp4";
/** 위 파일의 형식(H.264 High@5.0 + AAC-LC) - MediaSource.isTypeSupported 확인과 SourceBuffer 생성에 쓴다. */
export const SURPRISE_ENDING_VIDEO_STREAM_TYPE = 'video/mp4; codecs="avc1.640032, mp4a.40.2"';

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

/** 영상 투표 마감(2026-12-28 23:59:59 KST, 등록 마감과 같음). 이 시각이 지나면 투표 버튼을 숨기고 투표 요청도 보내지 않는다. */
export const VIDEO_VOTE_DEADLINE_MS = SUBMISSIONS_CLOSE_MS;

export function isVideoVoteClosed(now: number = Date.now()): boolean {
  return now > VIDEO_VOTE_DEADLINE_MS;
}

/**
 * 페이지별 배경음악 경로.
 * - DEFAULT_BGM_SRC: 일반 페이지(HOME/TIMELINE/ARCHIVE/STATISTICS/LETTER/FAN ART/VIDEO)
 * - SURPRISE_BGM_SRC: /surprise 전용
 */
export const DEFAULT_BGM_SRC = "/audio/Before_the_Snow_Melts.mp3";
export const SURPRISE_BGM_SRC = "/audio/decembers-quiet-turning.mp3";

/**
 * 일반 페이지 배경음악 기본 볼륨 (0~1) - 12/29 요청으로 1%(기존 9%).
 * 사용자가 직접 조절하면 localStorage에 저장되고, 그 값이 두 트랙 모두에 그대로 쓰인다.
 */
export const DEFAULT_BGM_VOLUME = 0.01;
/** /surprise(파이널 페이지) 엔딩곡 기본 볼륨 - 사이트 기본 음량 변경의 영향을 받지 않도록 기존 9% 유지. */
export const SURPRISE_BGM_DEFAULT_VOLUME = 0.09;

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
