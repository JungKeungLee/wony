import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { NextResponse } from "next/server";
import { ADMIN_UI_COOKIE_NAME } from "@/lib/siteMode";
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
  return (
    (await verifySessionValue(readCookie(request, ADMIN_COOKIE_NAME))) ||
    (await verifyOperatorSession(readCookie(request, OPERATOR_COOKIE_NAME)))
  );
}

/*
 * 운영자 전용 링크 - /operator#t=토큰. 토큰은 주소의 # 뒤에 있어 서버·Cloudflare 요청 기록에 남지 않고,
 * 페이지가 POST 본문으로 /api/admin/operator-redeem 에 보낸다. 토큰 원문은 어디에도 저장하지 않고
 * Workers KV(OPERATOR_TOKENS)에 SHA-256 해시 → {label, exp, used, revoked}만 둔다(scripts/operator-token.mjs로 발급·폐기).
 * - 유효기간: exp(초)가 지나면 거부. 재사용 방지: 처음 교환할 때 used=true로 바꿔 같은 링크는 다시 못 쓴다.
 * - 교환에 성공한 브라우저에는 토큰 유효기간까지 운영자 서명 쿠키(wony_operator, HttpOnly·Strict)를 준다.
 *   관리자 API는 매번 KV에서 폐기 여부를 다시 보므로, 폐기하면 그 즉시 권한이 사라진다.
 */
export const OPERATOR_COOKIE_NAME = "wony_operator";
const OPERATOR_CONTEXT = "wony-operator-session:v1";

type OperatorRecord = { label?: string; exp: number; used?: boolean; revoked?: boolean; usedAt?: number };
type OperatorStore = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expiration?: number }): Promise<void>;
};

async function operatorStore(): Promise<OperatorStore | null> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    return (env as unknown as { OPERATOR_TOKENS?: OperatorStore }).OPERATOR_TOKENS ?? null;
  } catch {
    return null;
  }
}

async function readOperatorRecord(store: OperatorStore, hash: string): Promise<OperatorRecord | null> {
  try {
    const raw = await store.get(`op:${hash}`);
    const rec = raw ? (JSON.parse(raw) as OperatorRecord) : null;
    return rec && Number.isSafeInteger(rec.exp) ? rec : null;
  } catch {
    return null;
  }
}

/** 토큰을 한 번만 교환한다. 성공하면 해시와 만료 시각(초)을, 없거나·만료·폐기·이미 사용이면 null. */
export async function redeemOperatorToken(token: unknown): Promise<{ hash: string; exp: number } | null> {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) return null;
  const store = await operatorStore();
  if (!store) return null;
  const hash = await sha256(token);
  const rec = await readOperatorRecord(store, hash);
  const now = Math.floor(Date.now() / 1000);
  if (!rec || rec.revoked || rec.used || rec.exp <= now) return null;
  await store.put(`op:${hash}`, JSON.stringify({ ...rec, used: true, usedAt: now }), { expiration: rec.exp + 86400 });
  return { hash, exp: rec.exp };
}

export async function setOperatorSession(response: NextResponse, hash: string, exp: number): Promise<void> {
  const maxAge = Math.max(0, exp - Math.floor(Date.now() / 1000));
  const value = `${hash}.${exp}.${await hmacSha256(signingSecret(), `${OPERATOR_CONTEXT}:${hash}:${exp}`)}`;
  response.cookies.set(OPERATOR_COOKIE_NAME, value, { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge });
  // 관리 버튼 표시용(권한 아님) - 운영자 세션과 같은 기간.
  response.cookies.set(ADMIN_UI_COOKIE_NAME, "1", { secure: true, sameSite: "lax", path: "/", maxAge });
}

async function verifyOperatorSession(value: string | undefined): Promise<boolean> {
  if (!value || !serverSecret("ADMIN_SIGNING_SECRET")) return false;
  const match = /^([A-Za-z0-9_-]{43})\.(\d{1,12})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if (!match) return false;
  const [, hash, expText, sig] = match;
  const exp = Number(expText);
  if (!Number.isSafeInteger(exp) || exp <= Math.floor(Date.now() / 1000)) return false;
  if (!timingSafeEqual(sig, await hmacSha256(signingSecret(), `${OPERATOR_CONTEXT}:${hash}:${exp}`))) return false;
  const store = await operatorStore();
  const rec = store ? await readOperatorRecord(store, hash) : null;
  return !!rec && !rec.revoked && rec.exp === exp;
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
}

export function clearAdminSession(response: NextResponse): void {
  response.cookies.set(ADMIN_COOKIE_NAME, "", { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 0 });
  response.cookies.set(OPERATOR_COOKIE_NAME, "", { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 0 });
}
