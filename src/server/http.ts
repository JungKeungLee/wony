import { NextResponse } from "next/server";

/**
 * 서버 API 공통 - 응답 형식, 같은 사이트에서 온 요청인지 확인, 방문자 IP, 요청 크기 제한.
 * 이 폴더(src/server)는 서버 전용이다. 클라이언트 컴포넌트에서 import하지 않는다.
 */

/** 화면에 그대로 보여줄 수 있는 문구만 담는 에러. 내부 오류 내용(DB 메시지 등)은 담지 않는다. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const NO_STORE = { "Cache-Control": "private, no-store" };

export function jsonResponse(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

/** 예상한 에러는 코드·문구를, 그 밖의 오류는 일반 문구만 돌려준다(내부 내용·비밀값이 응답·로그에 새지 않게). */
export function errorResponse(err: unknown, context: string): NextResponse {
  if (err instanceof ApiError) {
    return jsonResponse({ error: err.code, message: err.message }, err.status);
  }
  const name = err instanceof Error ? err.name : typeof err;
  const code = err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : "";
  const detail = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message).slice(0, 120) : "";
  console.error(`[api] ${context} 실패 (${name}${code ? ` ${code}` : ""})${detail ? ` ${detail}` : ""}`);
  return jsonResponse({ error: "server-error", message: "잠시 후 다시 시도해주세요." }, 500);
}

/**
 * 다른 사이트에서 몰래 보낸 요청(CSRF)을 막는다. 브라우저는 POST fetch에 항상 Origin을 붙이므로,
 * Origin이 없거나 이 사이트 주소와 다르면 거절한다.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (!origin || origin !== new URL(request.url).origin || (site && site !== "same-origin")) {
    throw new ApiError(403, "forbidden-origin", "허용되지 않은 요청입니다.");
  }
}

/** Cloudflare가 붙여주는 실제 방문자 IP. 로컬 개발에서는 x-forwarded-for, 그것도 없으면 "local". */
export function clientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "local"
  );
}

/** 본문을 읽기 전에 선언된 크기로 1차 차단한다(실제 크기는 파일 검사에서 다시 확인). */
export function assertBodySize(request: Request, maxBytes: number): void {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (!Number.isFinite(length) || length > maxBytes) {
    throw new ApiError(413, "too-large", "보낸 내용이 너무 큽니다.");
  }
}

export async function readJson(request: Request, maxBytes = 32 * 1024): Promise<Record<string, unknown>> {
  assertBodySize(request, maxBytes);
  try {
    const body = (await request.json()) as unknown;
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // 아래에서 공통 처리
  }
  throw new ApiError(400, "invalid-body", "요청 형식이 올바르지 않습니다.");
}

export async function readForm(request: Request, maxBytes: number): Promise<FormData> {
  assertBodySize(request, maxBytes);
  try {
    return await request.formData();
  } catch {
    throw new ApiError(400, "invalid-body", "요청 형식이 올바르지 않습니다.");
  }
}

/** 앞뒤 공백을 지운 문자열을 길이 범위 안에서만 받는다. */
export function requireText(value: unknown, field: string, min: number, max: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length < min || text.length > max) {
    throw new ApiError(400, "invalid-field", `${field}을(를) 확인해주세요.`);
  }
  return text;
}

export function requireInt(value: unknown, field: string, min: number, max: number): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ApiError(400, "invalid-field", `${field}을(를) 확인해주세요.`);
  }
  return n;
}
