import type { BroadcastMonthStat, BroadcastStats2026 } from "@/lib/types";

/**
 * 2026년 방송 결산(1월 1일 ~ 12월 29일 시작 방송). STATISTICS 페이지의 숫자는 전부 이 파일에서 나온다.
 *
 * - 1~11월 방송 횟수·방송 시간·최장·최단: 결산표 기준(확정값 - 바꾸지 않는다)
 * - 12월: 결산표가 없어 SOOP 다시보기 목록 기준(12/30 확인, 12/1~29 시작 방송). 방송 = 다시보기 묶음(broad_no) 수,
 *   방송 시간 = 공개된 다시보기 재생시간 합계. 결산표와 기준이 달라 실제보다 적을 수 있다(같은 방식으로 11월을 세면
 *   결산표보다 2회·10시간 51분 적음, 12/24·25·26·28은 일부 다시보기 파트가 공개되지 않음). 12월 결산표가 생기면
 *   아래 12월 한 줄만 그 값으로 바꾸고 DECEMBER_BASIS를 "summary"로 바꾼다. 12/29 방송(18:15:50 시작~12/30 아침 종료)은 공개된 다시보기 1편(11:46:54, 파일 시작 약 18:25)만 더했다.
 * - 콘텐츠·게임 순위(12/30 재집계): 2026년 1월 1일 ~ 12월 29일 시작 방송의 SOOP 다시보기 전체 375편(1시간 미만 포함,
 *   방송 시작일 기준 - 2025/12/31 방송을 1/1에 올린 1편은 제외, 11/30 방송을 12/1에 올린 1편은 포함). 제목의 게임명·약칭·
 *   서버명·대회명·관련 콘텐츠명과 SOOP 카테고리, ARCHIVE 기록(행사별 게임)으로 분류했다. 한 편에 여러 게임이 나오면 각각 센다.
 *   시간은 관련 다시보기 전체 재생시간(편별 초 단위 내림 합)이며 실제 게임·콘텐츠 진행 시간이 아니다(진행 구간 자료 없음).
 * - 다시보기 편수: SOOP 다시보기 목록 기준(클립·업로드 영상 제외)
 *   https://www.sooplive.com/station/whiteone325/vod/review?page=1
 *
 * 합계·평균·가장 오래 함께한 달·다시보기가 가장 많았던 달은 아래 monthly에서 계산한다 -
 * 숫자를 여러 곳에 따로 적지 않아 카드끼리 어긋날 일이 없다. 12월 결산이 나오면 monthly에
 * 한 줄을 추가하고 최장/최단·순위만 바꾸면 된다.
 */

/** "310:42:07" 같은 시:분:초 문자열을 초로 바꾼다(시는 24시간을 넘어도 그대로 누적). */
function hms(value: string): number {
  const [h, m, s] = value.split(":").map(Number);
  return h * 3600 + m * 60 + s;
}

const MONTHLY: BroadcastMonthStat[] = [
  { month: 1, broadcasts: 30, durationSeconds: hms("310:42:07"), vods: 31 },
  { month: 2, broadcasts: 28, durationSeconds: hms("296:31:15"), vods: 28 },
  { month: 3, broadcasts: 29, durationSeconds: hms("334:05:23"), vods: 29 },
  { month: 4, broadcasts: 23, durationSeconds: hms("322:08:37"), vods: 28 },
  { month: 5, broadcasts: 26, durationSeconds: hms("352:19:24"), vods: 39 },
  { month: 6, broadcasts: 27, durationSeconds: hms("301:48:42"), vods: 28 },
  { month: 7, broadcasts: 25, durationSeconds: hms("254:28:11"), vods: 34 },
  { month: 8, broadcasts: 21, durationSeconds: hms("353:07:22"), vods: 31 },
  { month: 9, broadcasts: 28, durationSeconds: hms("248:09:56"), vods: 31 },
  { month: 10, broadcasts: 30, durationSeconds: hms("305:40:33"), vods: 38 },
  { month: 11, broadcasts: 27, durationSeconds: hms("262:54:03"), vods: 27 },
  // 12월 1~29일 시작 방송 - SOOP 다시보기 기준(위 설명 참고). 최장 22:27:06(12/27)·최단 3:34:54(12/10)는 연간 최장·최단을 바꾸지 않는다.
  { month: 12, broadcasts: 26, durationSeconds: hms("318:30:03"), vods: 31 },
];

/** 12월 수치의 집계 기준 - "replay": SOOP 다시보기 기준(결산표 아님), "summary": 결산표 기준. */
export const DECEMBER_BASIS: "replay" | "summary" = "replay";
/** 최종 집계 기준일(이 날짜에 시작한 방송까지). */
export const STATS_CUTOFF_LABEL = "2026년 12월 29일";
/** 콘텐츠·게임 순위의 집계 기간. */
export const RANKING_PERIOD_LABEL = "2026년 1~12월";

const broadcastCount = MONTHLY.reduce((sum, m) => sum + m.broadcasts, 0);
const totalSeconds = MONTHLY.reduce((sum, m) => sum + m.durationSeconds, 0);
const pickMax = (key: "durationSeconds" | "vods") =>
  MONTHLY.reduce((best, m) => (m[key] > best[key] ? m : best), MONTHLY[0]);

export const BROADCAST_STATS_2026: BroadcastStats2026 = {
  periodLabel: "2026년 1월 1일 ~ 12월 29일",
  monthly: MONTHLY,

  vodCount: MONTHLY.reduce((sum, m) => sum + m.vods, 0),
  broadcastCount,
  totalSeconds,
  /** 총 방송시간 ÷ 방송 횟수, 초 단위 반올림 */
  averageSeconds: Math.round(totalSeconds / broadcastCount),
  mostActiveMonth: pickMax("durationSeconds"),
  mostVodsMonth: pickMax("vods"),

  /** 관련 다시보기의 전체 재생시간 합계 순위(합방·후열이 들어간 영상도 전체 재생시간 합산). 4위 충동서버 12편 159:15:08 */
  contents: [
    { rank: 1, name: "SBO 야구 · 타요 스타포스", vods: 29, durationSeconds: hms("275:00:03") },
    { rank: 2, name: "버컴 삼국지 · 촉나라", vods: 25, durationSeconds: hms("265:37:47") },
    { rank: 3, name: "픽크타", vods: 21, durationSeconds: hms("200:03:47") },
  ],

  /** 관련 다시보기 편수 순위 TOP 5(시청·응원 방송 포함, VRChat에는 SBO 등 VRChat 콘텐츠 포함). 시간은 관련 다시보기 전체 재생시간.
   * 게임을 특정할 수 없는 93편은 추측하지 않고 어느 게임에도 넣지 않았다. */
  games: [
    { rank: 1, name: "마인크래프트", vods: 94, durationSeconds: hms("1037:03:44") },
    { rank: 2, name: "VRChat", vods: 63, durationSeconds: hms("649:24:44") },
    { rank: 3, name: "배틀그라운드", vods: 57, durationSeconds: hms("571:44:13") },
    { rank: 4, name: "리그 오브 레전드", vods: 27, durationSeconds: hms("250:17:32") },
    { rank: 5, name: "메이플스토리", vods: 13, durationSeconds: hms("164:13:00") },
  ],

  longestStream: {
    durationSeconds: hms("37:41:49"),
    dateLabel: "4월 23~25일",
    title: "꾸한성 팰월드 → 금창서버",
  },
  shortestStream: {
    durationSeconds: hms("0:13:41"),
    dateLabel: "1월 14일",
    title: "꾸쟌 뿌드컵 응원",
  },

  // 24시간 이상 방송 목록과 10/12시간 이상·3시간 미만 횟수는 이전(10월 초) 집계라 이번 결산과
  // 맞지 않아 비워뒀다. 새 결산 수치가 생기면 채우면 되고, 비어 있으면 해당 섹션은 표시하지 않는다.
  marathonStreams: [],
  moreRecords: undefined,
};

/**
 * "9분 51초"/"9시간 51분" 형태로 포맷한다. 시간이 0이면 "8분 40초"처럼 시간
 * 단위를 생략한다. 값은 항상 정수로 반올림해서 보여준다(카운트업 애니메이션
 * 중간의 소수점 값이 들어와도 안전하다).
 */
export function formatDuration(hours: number, minutes: number, seconds?: number): string {
  const h = Math.round(hours);
  const m = Math.round(minutes);
  if (seconds === undefined) {
    return h > 0 ? `${h.toLocaleString("en-US")}시간 ${m}분` : `${m}분`;
  }
  const s = Math.round(seconds);
  if (h > 0) return `${h.toLocaleString("en-US")}시간 ${m}분 ${s}초`;
  return `${m}분 ${s}초`;
}

/**
 * 초를 "3,341시간 55분 33초" / "13분 41초" 형태로 포맷한다(카운트업 중간값도 정수로 내림).
 * omitZeroSeconds면 "252시간 30분"처럼 0초를 생략한다 - 카운트업 숫자에는 쓰지 않는다
 * (애니메이션 도중 "초"가 깜빡이며 사라질 수 있다).
 */
export function formatSeconds(totalSeconds: number, { omitZeroSeconds = false } = {}): string {
  const t = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  if (omitZeroSeconds && s === 0 && h > 0) return formatDuration(h, m);
  return formatDuration(h, m, s);
}

/** 초를 "310:42:07" 형태로 포맷한다. 시는 24시간을 넘어도 누적 그대로 표시한다. */
export function formatHms(totalSeconds: number): string {
  const t = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** 월 번호를 "8월" 형태로. */
export function formatMonthKo(month: number): string {
  return `${month}월`;
}
