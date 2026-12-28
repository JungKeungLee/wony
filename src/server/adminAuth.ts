import type { NextResponse } from "next/server";
import { ADMIN_EDIT_COOKIE_NAME, ADMIN_UI_COOKIE_NAME } from "@/lib/siteMode";
import { ApiError } from "./http";
import { hmacSha256, sha256, timingSafeEqual } from "./signing";
import { serverSecret } from "./supabaseAdmin";

/**
 * 관리자 인증 - 관리자 키(ADMIN_KEY)로 로그인하면 ADMIN_SIGNING_SECRET으로 서명한 쿠키를 발급한다.
 * 쿠키는 HttpOnly·Secure·SameSite=Strict라 스크립트로 읽거나 다른 사이트에서 실어 보낼 수 없다.
 * 화면 표시용 쿠키(wony_admin_ui)는 권한과 무관하며, 쓰기 권한은 오직 이 서명 쿠키로만 판단한다.
 * 미리보기 키(FULL_PREVIEW_KEY)와는 별개라, 미리보기 링크가 공유돼도 관리자 권한은 생기지 않는다.
 */

export const ADMIN_COOKIE_NAME = "wony_admin";
const ADMIN_SESSION_SECONDS = 60 * 60 * 12; // 12시간
const CONTEXT = "wony-admin-session:v1";

function signingSecret(): string {
  const secret = serverSecret("ADMIN_SIGNING_SECRET");
  if (!secret) throw new ApiError(503, "admin-not-configured", "관리자 기능이 아직 설정되지 않았습니다.");
  return secret;
}

export async function isValidAdminKey(supplied: unknown): Promise<boolean> {
  const key = serverSecret("ADMIN_KEY");
  if (!key || typeof supplied !== "string" || supplied.length === 0 || supplied.length > 256) return false;
  // 해시끼리 비교해 길이·내용과 무관하게 같은 시간으로 비교한다.
  return timingSafeEqual(await sha256(supplied), await sha256(key));
}

async function createSessionValue(nowMs = Date.now()): Promise<string> {
  const expiresAt = Math.floor(nowMs / 1000) + ADMIN_SESSION_SECONDS;
  return `${expiresAt}.${await hmacSha256(signingSecret(), `${CONTEXT}:${expiresAt}`)}`;
}

async function verifySessionValue(value: string | undefined, nowMs = Date.now()): Promise<boolean> {
  if (!value || !serverSecret("ADMIN_SIGNING_SECRET")) return false;
  const match = /^(\d{1,12})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if (!match) return false;
  const expiresAt = Number(match[1]);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(nowMs / 1000)) return false;
  return timingSafeEqual(match[2], await hmacSha256(signingSecret(), `${CONTEXT}:${expiresAt}`));
}

function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return undefined;
}

export async function isAdminRequest(request: Request): Promise<boolean> {
  return verifySessionValue(readCookie(request, ADMIN_COOKIE_NAME));
}

export async function requireAdmin(request: Request): Promise<void> {
  if (!(await isAdminRequest(request))) {
    throw new ApiError(401, "admin-required", "관리자 로그인이 필요합니다. /admin 에서 로그인해주세요.");
  }
}

export async function setAdminSession(response: NextResponse): Promise<void> {
  response.cookies.set(ADMIN_COOKIE_NAME, await createSessionValue(), {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
    maxAge: ADMIN_SESSION_SECONDS,
  });
  // 관리 버튼 표시용(권한 아님). 기존 미리보기 진입 때와 같은 쿠키를 함께 심어 관리 화면이 보이게 한다.
  response.cookies.set(ADMIN_UI_COOKIE_NAME, "1", { secure: true, sameSite: "lax", path: "/", maxAge: ADMIN_SESSION_SECONDS });
  // 수정·삭제 버튼은 관리자 로그인 때만 보이게(미리보기 링크와 분리) - 서명 쿠키와 같은 시간 동안 유지.
  response.cookies.set(ADMIN_EDIT_COOKIE_NAME, "1", { secure: true, sameSite: "lax", path: "/", maxAge: ADMIN_SESSION_SECONDS });
}

export function clearAdminSession(response: NextResponse): void {
  response.cookies.set(ADMIN_COOKIE_NAME, "", { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 0 });
  response.cookies.set(ADMIN_EDIT_COOKIE_NAME, "", { secure: true, sameSite: "lax", path: "/", maxAge: 0 });
}
