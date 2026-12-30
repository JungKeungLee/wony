export interface NavItem {
  label: string;
  href: string;
}

export interface TimelineMonthData {
  /** 1~12 */
  month: number;
  /** 영문 월 이름, 예: "JANUARY" */
  monthLabel: string;
  /** 표시용 날짜, 예: "2026.01" */
  date: string;
  title: string;
  description: string;
  quote: string;
  /** 첫 번째 항목이 대표 이미지, 나머지는 추가 이미지 */
  images: string[];
  /** true면 해당 월을 시각적으로 강조 */
  featured?: boolean;
}

/**
 * Supabase timeline_images 테이블 한 행. TimelineMonthData.month와 연결되는
 * "관리자가 직접 업로드한" 이미지로, 대표 이미지(is_cover = true, 월당 최대 1장)와
 * 작은 이미지(is_cover = false, sort_order 1~2, 월당 최대 2장) 둘 다를 나타낸다.
 * DB의 sort_order check 제약은 여전히 1~3을 허용하지만(완화/삭제하지 않음),
 * 화면(TimelineMonth)에서는 슬롯 1~2까지만 노출한다.
 * 대표 이미지가 없으면 기존처럼 TimelineMonthData.images[0](정적 fallback, 아직 실제
 * 파일이 없으면 Placeholder)이 보인다.
 */
export interface TimelineImageRow {
  id: string;
  month: number;
  /** Storage 객체 경로. 공개 URL은 getTimelineImageUrl()로 계산한다. */
  image_path: string;
  is_cover: boolean;
  /** 작은 이미지 슬롯 순서. 화면에는 1~2만 노출되며, 대표 이미지는 항상 null. */
  sort_order: number | null;
  created_at: string;
  updated_at: string;
}

/** Supabase letters 테이블 한 행 */
export interface Letter {
  id: string;
  nickname: string;
  content: string;
  message_2027: string;
  is_anonymous: boolean;
  is_approved: boolean;
  created_at: string;
}

/** 편지 등록 시 클라이언트가 채우는 값 (id/is_approved/created_at은 DB 기본값 사용) */
export type LetterInput = Pick<
  Letter,
  "nickname" | "content" | "message_2027" | "is_anonymous"
>;

/**
 * Supabase fan_arts 테이블 한 행. nickname/title/message는 더 이상 입력받지 않아 항상
 * null로 저장되지만(신규 등록 기준), 과거에 값이 있던 기존 데이터를 위해 타입은
 * nullable로 유지한다 - 화면에서는 어느 쪽이든 표시하지 않는다.
 */
export interface FanArt {
  id: string;
  nickname: string | null;
  title: string | null;
  message: string | null;
  /** Storage 객체 경로. 공개 URL은 getFanArtImageUrl()로 계산한다. */
  image_path: string;
  is_approved: boolean;
  created_at: string;
}

/** 지원하는 영상 플랫폼. 새 플랫폼을 추가할 때 이 유니온에만 추가하면 된다. */
export type VideoPlatform = "youtube" | "soop";

/** VIDEO(WONY CINEMA) 클립 카테고리. 새 카테고리를 추가할 때 이 유니온에만 추가하면 된다. */
export type VideoCategory = "legend" | "funny" | "touching" | "collab" | "game" | "fan_pick";

/** Supabase videos 테이블 한 행 */
export interface VideoItem {
  id: string;
  nickname: string;
  title: string;
  platform: VideoPlatform;
  video_url: string;
  video_id: string;
  message: string | null;
  /** 1~12. 어느 달의 하이라이트 클립인지 */
  month: number;
  category: VideoCategory;
  /** null = 일반 클립, 1~3 = 2026 BEST #1~#3. 관리자가 Dashboard에서만 설정한다. */
  best_rank: number | null;
  /**
   * Storage(video-thumbnails 버킷)에 저장된 대표 썸네일 객체 경로. SOOP처럼
   * platform 기준으로 썸네일 URL을 바로 계산할 수 없는 영상에서만 채워진다(등록
   * 시점에 자동 추출되거나, 실패 시 사용자가 직접 올린 이미지). null이면 화면에서
   * getVideoThumbnail(platform, video_id) 기준으로 계산한 기존 방식으로 자연히
   * 폴백한다. 공개 URL은 getVideoThumbnailUrl()로 계산한다.
   */
  thumbnail_path: string | null;
  is_approved: boolean;
  created_at: string;
}

/**
 * 영상 등록 시 클라이언트가 채우는 값. nickname/message는 더 이상 화면에서 입력받지
 * 않으므로 여기 포함하지 않는다(실제 INSERT 시 lib/videos.ts가 내부적으로 채운다).
 * best_rank도 폼에 노출하지 않고 관리자가 별도로 설정한다. thumbnail_path는 폼이
 * (자동 추출 또는 수동 업로드로) 직접 계산해서 넘긴다 - 없으면 null.
 */
export type VideoInput = Pick<
  VideoItem,
  "title" | "platform" | "video_url" | "video_id" | "month" | "category" | "thumbnail_path"
>;

/** Supabase archive_images 테이블 한 행. src/data/archive.ts의 ArchiveItem.id와 archive_id로 연결된다. */
export interface ArchiveImage {
  id: string;
  archive_id: string;
  /** Storage 객체 경로. 공개 URL은 getArchiveImageUrl()로 계산한다. */
  image_path: string;
  created_at: string;
  updated_at: string;
}

/**
 * Supabase archive_comments 테이블 한 행 ("그날의 기록 / MEMORY NOTE").
 * src/data/archive.ts의 ArchiveItem.id와 archive_id로 1:1 연결된다(항목당 코멘트 1개).
 */
export interface ArchiveComment {
  id: string;
  archive_id: string;
  comment: string;
  created_at: string;
  updated_at: string;
}

/**
 * Supabase archive_entries 테이블 한 행. ARCHIVE의 기본 데이터(날짜/메인주제/서브주제/
 * 해시태그)를 담는다 - src/data/archive.ts의 정적 배열을 대체하는 실시간 소스다.
 * archive_id는 archive_images/archive_comments와 동일한 값으로 계속 연결되므로
 * 절대 바꾸지 않는다(수정 가능한 값은 date/title/description/tags뿐).
 */
export interface ArchiveEntryRow {
  id: string;
  archive_id: string;
  date: string;
  title: string;
  description: string | null;
  tags: string[];
  created_at: string;
  updated_at: string;
  /** null이면 삭제되지 않은 기록. 값이 있으면 soft delete된 시각(화면에서는 숨겨진다). */
  deleted_at: string | null;
}

/** ARCHIVE 기록 등록/수정 시 클라이언트가 채우는 값. archive_id는 서버(클라이언트 코드)가 자동 생성한다. */
export interface ArchiveEntryInput {
  date: string;
  title: string;
  description: string | null;
  tags: string[];
}

/** Footer 등에서 쓰는 링크. href가 없으면(null) 클릭 불가능한 placeholder로 표시한다. */
export interface FooterLink {
  label: string;
  href: string | null;
}

/** STATISTICS 페이지의 큰 숫자 카드 (Count Up 애니메이션 대상) */
export interface HighlightStat {
  /** Count Up 목표 숫자 */
  value: number;
  /** 숫자 뒤에 붙는 단위, 예: "h" */
  suffix?: string;
  /** 소수점 자리수 (기본 0) */
  decimals?: number;
  /** "9H 52M"처럼 두 번째 숫자가 함께 카운트업돼야 할 때만 넘긴다. */
  secondaryValue?: number;
  /**
   * 카운트업 중간값을 받아 실제 표시 문자열을 직접 만든다. 넘기면 value/
   * suffix/decimals 대신 이 함수의 결과를 그대로 보여준다(예: "2,762H",
   * "9H 52M"처럼 기존 단일 숫자+suffix 포맷으로 표현하기 어려운 경우용).
   */
  format?: (primary: number, secondary: number) => string;
  /** 카드 상단 영문 라벨, 예: "BROADCASTS" */
  label: string;
  /** 짧은 한글 설명 */
  description: string;
  /** true면 더 크게 강조해서 보여준다 */
  featured?: boolean;
  /**
   * true면 숫자가 길어질 때 공백에서 자연스럽게 줄바꿈되는 것을 허용한다
   * (기본값 false = 항상 한 줄 유지). "9H 52M"처럼 두 줄로 꺾여도 괜찮은
   * 평균 카드에만 true로 준다 - "2,762H"/"3,000H"처럼 한 줄을 유지해야
   * 하는 숫자는 기본값(false)을 그대로 쓴다.
   */
  allowWrap?: boolean;
}

/** 숫자가 아닌 기록/에피소드성 항목 (가장 오래 방송한 날 등) */
/** 숫자가 아닌 기록/에피소드성 항목(가장 긴 방송 등). value가 이 카드의
 * 핵심 숫자로, 다른 필드보다 가장 크게 강조해서 보여준다. */
export interface RecordStat {
  /** 카드 상단 작은 라벨, 예: "가장 긴 방송" */
  title: string;
  /** "8월"/"5월"처럼 value보다 작게 보여줄 보조 텍스트(월간 기록에서만 사용). */
  badge?: string;
  /** 이 카드의 핵심 숫자 - 가장 크게 보여준다. 예: "48H 30M" */
  value: string;
  /** value 아래 작게 보여줄 날짜 등 보조 정보, 예: "2026.08.07" */
  detail?: string;
  /** 방송 제목/멘트 등 인용구. 줄바꿈은 "\n"으로 표현한다. */
  quote?: string;
  description?: string;
  /** 디자인을 위해 반올림/단순화해 표시한 값의 정확한 원본 - 화면에는
   * 보여주지 않고 데이터 출처 확인용으로만 남겨둔다. */
  rawValue?: string;
}

export interface TopContentItem {
  rank: number;
  name: string;
  detail: string;
}

export interface QuoteOfTheYearData {
  quote: string;
  date: string;
  description: string;
}

/** 월별 차트 항목. broadcasts/durationSeconds는 결산표, vods는 SOOP 다시보기 목록 기준. */
export interface MonthlyStat {
  /** 1~12 */
  month: number;
  /** 방송 횟수 */
  broadcasts: number;
  /** 방송 시간(초). 화면에는 "310:42:07"처럼 시:분:초로 보여준다. */
  durationSeconds: number;
  /** 다시보기 편수 */
  vods: number;
}

/** STATISTICS 페이지 전체 데이터. src/data/statistics.ts에서 채운다. */
export interface StatisticsData {
  records: RecordStat[];
  topContents: TopContentItem[];
  topGames: TopContentItem[];
  quoteOfTheYear: QuoteOfTheYearData;
  monthly: MonthlyStat[];
}

/** BROADCAST_STATS_2026.monthly 항목 - MonthlyStat과 같은 모양이다. */
export type BroadcastMonthStat = MonthlyStat;

/** TOP 3 CONTENT(가장 오래 함께했던 콘텐츠) - 관련 다시보기 전체 재생시간 합계 순위. */
export interface BroadcastContentRecord {
  rank: number;
  name: string;
  /** 관련 다시보기 편수 */
  vods: number;
  /** 관련 다시보기 전체 재생시간 합계(초) */
  durationSeconds: number;
}

/** TOP 3 GAME(다시보기에 가장 많이 등장한 게임) - 관련 다시보기 편수 순위. */
export interface BroadcastGameRecord {
  rank: number;
  name: string;
  vods: number;
  /** 관련 다시보기 전체 재생시간 합계(초) - 실제 게임 플레이 시간이 아니다 */
  durationSeconds: number;
}

/** LONGEST CONTENT / MOST FEATURED GAMES 섹션이 그리는 순위 항목(표시용 문자열). */
export interface BroadcastRankedRecord {
  rank: number;
  name: string;
  /** 크게 보여줄 값, 예: "265시간 37분 47초" / "51편" */
  value: string;
  /** 작게 보여줄 보조 정보, 예: "다시보기 25편" */
  detail?: string;
}

export interface MarathonStreamRecord {
  /** 예: "02.18" */
  date: string;
  title: string;
  /** 예: "24H 08M" */
  duration: string;
}

/** 최장/최단 방송 한 건. */
export interface BroadcastStreamRecord {
  durationSeconds: number;
  /** 예: "4월 23~25일" */
  dateLabel: string;
  /** 방송 제목 */
  title: string;
}

/**
 * STATISTICS 페이지의 2026 결산 데이터. src/data/broadcastStats.ts의 BROADCAST_STATS_2026
 * 한 곳에서만 관리하며, 합계·평균·최대 달은 monthly에서 계산한 값이다.
 */
export interface BroadcastStats2026 {
  /** 예: "2026년 1~11월" */
  periodLabel: string;
  monthly: BroadcastMonthStat[];

  /** 다시보기 편수 합계 */
  vodCount: number;
  /** 방송 횟수 합계(방송일 수가 아님) */
  broadcastCount: number;
  totalSeconds: number;
  averageSeconds: number;
  /** 방송 시간이 가장 길었던 달 */
  mostActiveMonth: BroadcastMonthStat;
  /** 다시보기가 가장 많았던 달 */
  mostVodsMonth: BroadcastMonthStat;

  contents: BroadcastContentRecord[];
  games: BroadcastGameRecord[];
  longestStream: BroadcastStreamRecord;
  shortestStream: BroadcastStreamRecord;

  /** 24시간 이상 방송 목록. 비어 있으면 MARATHON STREAMS 섹션을 표시하지 않는다. */
  marathonStreams: MarathonStreamRecord[];
  /** "조금 더 자세히" 보조 기록. 없으면 MORE RECORDS 블록을 표시하지 않는다. */
  moreRecords?: {
    over10HoursCount: number;
    over12HoursCount: number;
    under3HoursCount: number;
  };
}
