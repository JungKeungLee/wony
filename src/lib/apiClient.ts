/**
 * 브라우저에서 서버 API(/api/submit/*, /api/admin/*)를 부르는 도우미.
 * 서버가 돌려준 안내 문구를 그대로 에러 메시지로 쓴다(내부 오류 내용은 서버가 숨긴다).
 */

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

const FALLBACK_MESSAGES: Record<number, string> = {
  401: "관리자 로그인이 필요합니다. /admin 에서 로그인해주세요.",
  413: "보낸 내용이 너무 큽니다.",
  429: "요청이 많아요. 잠시 후 다시 시도해주세요.",
};

export async function callApi<T = unknown>(path: string, body: Record<string, unknown> | FormData): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: body instanceof FormData ? undefined : { "Content-Type": "application/json" },
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiRequestError(0, "network", "네트워크 연결을 확인해주세요.");
  }

  const data = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
  if (!res.ok) {
    throw new ApiRequestError(
      res.status,
      data?.error ?? "error",
      data?.message ?? FALLBACK_MESSAGES[res.status] ?? "잠시 후 다시 시도해주세요."
    );
  }
  return data as T;
}

export async function getAdminSession(): Promise<boolean> {
  try {
    const res = await fetch("/api/admin/session", { credentials: "same-origin", cache: "no-store" });
    if (!res.ok) return false;
    return ((await res.json()) as { admin?: boolean }).admin === true;
  } catch {
    return false;
  }
}
