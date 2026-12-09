import { getBaseSiteMode } from "@/lib/siteMode";

const UNLOCKED_STORAGE_KEY = "surpriseUnlocked";
const STARS_STORAGE_KEY = "wony-surprise-stars";
/** 정식 공개 1회 초기화를 이 브라우저에서 이미 확인했다는 기록. 값이 있으면 다시는 초기화하지 않는다. */
const LAUNCH_RESET_STORAGE_KEY = "wony-star-reset-v1";
/** 운영 미리보기의 "별 초기화 테스트" 버튼으로 초기화한 기록. 정식 공개용 기록과 따로 둔다. */
const PREVIEW_TEST_RESET_STORAGE_KEY = "wony-star-reset-test-v1";
const STAR_COUNT = 7;

/**
 * 정식 공개 시점 1회 초기화를 켤지. 정식 공개 빌드(NEXT_PUBLIC_SITE_MODE=public)이면서
 * NEXT_PUBLIC_STAR_LAUNCH_RESET=on 일 때만 동작한다 - 기본은 꺼져 있다.
 */
function isLaunchResetEnabled(): boolean {
  return process.env.NEXT_PUBLIC_STAR_LAUNCH_RESET === "on" && getBaseSiteMode() === "public";
}

/**
 * 정식 공개 전(사전 공개 기간)에 별 7조각을 모두 모은 브라우저만 한 번 초기화한다.
 *  - 7개를 모두 모았으면: 수집 목록과 해금 기록을 함께 지워 /surprise가 다시 잠긴다.
 *  - 0~6개면: 진행도를 그대로 둔다. 첫 방문 인트로 기록(wony-star-intro-seen)은 어느 경우에도 건드리지 않는다.
 *  - 어느 경우든 적용 기록을 남겨, 이후 다시 7개를 모아도 재초기화하지 않는다.
 * 여러 곳에서 불러도 안전하다(기록이 있으면 아무것도 하지 않는다).
 */
export function applyLaunchStarReset() {
  if (typeof window === "undefined" || !isLaunchResetEnabled()) return;
  try {
    const storage = window.localStorage;
    if (storage.getItem(LAUNCH_RESET_STORAGE_KEY)) return;
    clearIfAllCollected(storage);
    storage.setItem(LAUNCH_RESET_STORAGE_KEY, new Date().toISOString());
  } catch {
    // localStorage를 쓸 수 없는 환경이면 초기화하지 않는다.
  }
}

/**
 * 공통 초기화 로직: 7개를 모두 모았을 때만 수집 목록과 해금 기록을 함께 지운다(0~6개, 인트로 기록은 그대로).
 * 지웠으면 true.
 */
function clearIfAllCollected(storage: Storage): boolean {
  let collected = 0;
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STARS_STORAGE_KEY) ?? "[]");
    if (Array.isArray(parsed)) collected = new Set(parsed.filter((v) => typeof v === "string")).size;
  } catch {
    // 저장값이 깨져 있으면 7개를 모은 것으로 보지 않는다.
  }
  if (collected < STAR_COUNT) return false;
  storage.removeItem(STARS_STORAGE_KEY);
  storage.removeItem(UNLOCKED_STORAGE_KEY);
  return true;
}

export type PreviewTestResetResult = "reset" | "kept" | "already" | "unavailable";

/**
 * 운영 미리보기 전용 "별 초기화 테스트" - 버튼을 눌렀을 때만 실행한다. 정식 공개 초기화와 같은 로직으로
 * 7/7이면 0/7로 돌리고 /surprise를 다시 잠근다. 실제로 초기화한 경우에만 테스트 기록을 남겨,
 * 같은 브라우저에서 다시 7개를 모은 뒤에는 재초기화하지 않는다(0~6개에서 누르면 아무것도 바꾸지 않는다).
 */
export function applyPreviewTestStarReset(): PreviewTestResetResult {
  if (typeof window === "undefined") return "unavailable";
  try {
    const storage = window.localStorage;
    if (storage.getItem(PREVIEW_TEST_RESET_STORAGE_KEY)) return "already";
    if (!clearIfAllCollected(storage)) return "kept";
    storage.setItem(PREVIEW_TEST_RESET_STORAGE_KEY, new Date().toISOString());
    return "reset";
  } catch {
    return "unavailable";
  }
}

/** 별 7개를 모두 모아 SURPRISE/ENDING 페이지가 잠금 해제됐는지 확인한다. */
export function readSurpriseUnlocked(): boolean {
  if (typeof window === "undefined") return false;
  applyLaunchStarReset();
  return window.localStorage.getItem(UNLOCKED_STORAGE_KEY) === "true";
}

export function writeSurpriseUnlocked() {
  try {
    window.localStorage.setItem(UNLOCKED_STORAGE_KEY, "true");
  } catch {
    // 시크릿 모드 등 localStorage를 쓸 수 없는 환경에서도 이번 세션 안에서는 계속 동작해야 한다.
  }
}
