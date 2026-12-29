import { LAUNCH_STATUS_PATH } from "./launchSchedule";

/** 히든 페이지 연말 결산 영상 ID(app/api/year-end-video). */
export const YEAR_END_VIDEO_PATH = "/api/year-end-video";
/** 첫 진입 인트로 영상 ID(app/api/intro-video) - 연말 결산 영상과 별도 설정. */
export const INTRO_VIDEO_PATH = "/api/intro-video";

/**
 * 서버 API 경로 목록 - proxy.ts(없는 경로는 바로 404)와 각 라우트가 같은 목록을 쓴다.
 * 비밀값이 없는 상수만 둔다(클라이언트에서 import해도 안전).
 */

export const SUBMIT_KINDS = ["letter", "fan-art", "video"] as const;
export type SubmitKind = (typeof SUBMIT_KINDS)[number];

export const ADMIN_OPS = [
  "session",
  "login",
  "logout",
  "operator-redeem",
  "archive-entry-create",
  "archive-entry-update",
  "archive-entry-delete",
  "archive-comment-create",
  "archive-comment-update",
  "archive-comment-delete",
  "archive-image-upload",
  "archive-image-replace",
  "archive-image-delete",
  "timeline-cover-upload",
  "timeline-cover-replace",
  "timeline-cover-delete",
  "timeline-small-upload",
  "timeline-small-delete",
] as const;
export type AdminOp = (typeof ADMIN_OPS)[number];

const API_PATHS: ReadonlySet<string> = new Set([
  ...SUBMIT_KINDS.map((k) => `/api/submit/${k}`),
  ...ADMIN_OPS.map((op) => `/api/admin/${op}`),
  LAUNCH_STATUS_PATH,
  YEAR_END_VIDEO_PATH,
  INTRO_VIDEO_PATH,
]);

export function isKnownApiPath(pathname: string): boolean {
  return API_PATHS.has(pathname);
}
