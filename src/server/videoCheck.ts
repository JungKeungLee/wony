import { parseVideoUrl } from "@/lib/videoPlatform";
import type { VideoPlatform } from "@/lib/types";
import { ApiError } from "./http";
import { checkImageBytes, MAX_UPLOAD_BYTES, type CheckedImage } from "./imageCheck";

/**
 * 영상 URL 검증과 SOOP 대표 이미지 가져오기.
 * SSRF 방지: 서버가 여는 주소는 검증한 영상 ID로 서버가 직접 조립한 주소(YouTube oEmbed, SOOP VOD 페이지)와
 * 허용한 SOOP 이미지 호스트뿐이다. 방문자가 보낸 URL을 그대로 열지 않는다. 리다이렉트도 최종 주소의
 * 호스트를 다시 확인한다(wrangler.jsonc의 global_fetch_strictly_public으로 내부망 접근도 막혀 있다).
 */

const FETCH_TIMEOUT_MS = 6000;
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const SOOP_ID = /^\d{1,12}$/;
const SOOP_HOSTS = [".sooplive.com", ".sooplive.co.kr", ".afreecatv.com"];

export interface CheckedVideo {
  platform: VideoPlatform;
  videoId: string;
  /** 저장할 주소 - 방문자 입력 대신 영상 ID로 다시 만든 표준 주소 */
  canonicalUrl: string;
  /** SOOP 페이지의 대표 이미지 주소(검증 전) */
  soopImageUrl: string | null;
}

function isSoopHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return SOOP_HOSTS.some((suffix) => host.endsWith(suffix) || host === suffix.slice(1));
}

async function limitedText(res: Response, maxBytes: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(merged);
}

function metaContent(html: string, property: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+property=["']${property}["'][^>]*content=["']([^"']+)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*property=["']${property}["']`, "i"),
  ];
  for (const p of patterns) {
    const m = html.match(p);
    if (m?.[1]) return m[1].replace(/&amp;/g, "&");
  }
  return null;
}

export function parseSubmittedUrl(raw: unknown): { platform: VideoPlatform; videoId: string } {
  const parsed = typeof raw === "string" && raw.length <= 500 ? parseVideoUrl(raw) : null;
  if (!parsed) throw new ApiError(400, "invalid-url", "현재 YouTube와 SOOP 영상만 등록할 수 있습니다.");
  const pattern = parsed.platform === "youtube" ? YOUTUBE_ID : SOOP_ID;
  if (!pattern.test(parsed.videoId)) throw new ApiError(400, "invalid-url", "영상 주소를 다시 확인해주세요.");
  return { platform: parsed.platform as VideoPlatform, videoId: parsed.videoId };
}

/** 실제로 공개된 영상인지 확인한다. 없거나 비공개면 등록하지 않는다. */
export async function verifyVideo(platform: VideoPlatform, videoId: string): Promise<CheckedVideo> {
  if (platform === "youtube") {
    const watch = `https://www.youtube.com/watch?v=${videoId}`;
    let res: Response;
    try {
      res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch {
      throw new ApiError(503, "video-check-unavailable", "영상 확인에 실패했어요. 잠시 후 다시 시도해주세요.");
    }
    if (res.status !== 200) {
      throw new ApiError(400, "video-unavailable", "찾을 수 없거나 공개되지 않은 영상이에요.");
    }
    return { platform, videoId, canonicalUrl: watch, soopImageUrl: null };
  }

  const pageUrl = `https://vod.sooplive.co.kr/player/${videoId}`;
  let html: string;
  try {
    const res = await fetch(pageUrl, {
      headers: { "User-Agent": BROWSER_UA, Accept: "text/html" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok || !isSoopHost(new URL(res.url || pageUrl).hostname)) throw new Error("bad page");
    html = await limitedText(res, MAX_PAGE_BYTES);
  } catch {
    throw new ApiError(503, "video-check-unavailable", "영상 확인에 실패했어요. 잠시 후 다시 시도해주세요.");
  }
  // 없는 VOD도 200으로 응답하지만 og:title이 없다.
  if (!metaContent(html, "og:title")) {
    throw new ApiError(400, "video-unavailable", "찾을 수 없거나 공개되지 않은 영상이에요.");
  }
  return { platform, videoId, canonicalUrl: pageUrl, soopImageUrl: metaContent(html, "og:image") };
}

/** SOOP 대표 이미지를 내려받아 검사한다. 허용 호스트가 아니거나 실패하면 null(영상 등록은 계속). */
export async function fetchSoopImage(imageUrl: string | null): Promise<CheckedImage | null> {
  if (!imageUrl) return null;
  let url: URL;
  try {
    url = new URL(imageUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !isSoopHost(url.hostname)) return null;
  try {
    const res = await fetch(url, { headers: { "User-Agent": BROWSER_UA }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok || !isSoopHost(new URL(res.url || url.href).hostname)) return null;
    if (Number(res.headers.get("content-length") ?? "0") > MAX_UPLOAD_BYTES) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    return checkImageBytes(bytes);
  } catch {
    return null;
  }
}
