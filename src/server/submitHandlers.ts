import { getServerLaunchPhase } from "@/server/launchClock";
import { VIDEO_CATEGORIES } from "@/lib/videoCategory";
import type { VideoCategory } from "@/lib/types";
import { ApiError, clientIp, readForm, readJson, requireInt, requireText } from "./http";
import { readImageField, MAX_UPLOAD_BYTES, type CheckedImage } from "./imageCheck";
import { enforceRateLimit } from "./rateLimit";
import { getPublicKeyClient } from "./supabaseAdmin";
import { verifyTurnstile } from "./turnstile";
import { fetchSoopImage, parseSubmittedUrl, verifyVideo } from "./videoCheck";

/**
 * 방문자 등록(편지·팬아트·영상). 순서: 방문자별 제한 → 입력 검사 → Turnstile → 외부 확인 → 저장.
 * 저장은 서버 전용 키로만 하고, 방문자가 정할 수 없는 값(id·작성일·BEST 순위·공개 여부)은 여기서 고정한다.
 * 업로드 파일은 실제 형식·크기를 검사한 뒤에만 Storage에 올리고, DB 저장이 실패하면 지운다.
 */

const FAN_ART_BUCKET = "fan-art";
const VIDEO_THUMBNAIL_BUCKET = "video-thumbnails";
const HIDDEN_NICKNAME_PLACEHOLDER = "-";
const FORM_LIMIT = MAX_UPLOAD_BYTES + 64 * 1024;

export async function submitLetter(request: Request): Promise<{ ok: true }> {
  const ip = clientIp(request);
  await enforceRateLimit("letter", ip);
  const body = await readJson(request);
  const row = {
    nickname: requireText(body.nickname, "닉네임", 1, 30),
    content: requireText(body.content, "편지 내용", 1, 2000),
    message_2027: requireText(body.message_2027, "2027년 메시지", 1, 300),
    // 사전 공개 화면에는 익명 선택이 없으므로 항상 false
    is_anonymous: getServerLaunchPhase() !== "public" ? false : body.is_anonymous === true,
    is_approved: true,
  };
  await verifyTurnstile(request, body.token, "letter", ip);

  const { error } = await getPublicKeyClient().from("letters").insert([row]);
  if (error) throw error;
  return { ok: true };
}

async function uploadChecked(bucket: string, path: string, image: CheckedImage): Promise<void> {
  const { error } = await getPublicKeyClient().storage.from(bucket).upload(path, image.bytes, {
    contentType: image.mime,
    upsert: false,
  });
  if (error) throw error;
}

async function removeQuietly(bucket: string, path: string): Promise<void> {
  try {
    await getPublicKeyClient().storage.from(bucket).remove([path]);
  } catch {
    console.error(`[api] 업로드 정리 실패 bucket=${bucket}`);
  }
}

export async function submitFanArt(request: Request): Promise<{ ok: true }> {
  const ip = clientIp(request);
  await enforceRateLimit("fanArt", ip);
  const form = await readForm(request, FORM_LIMIT);
  const image = (await readImageField(form, "image", true))!;
  await verifyTurnstile(request, form.get("token"), "fan-art", ip);

  const path = `${new Date().getFullYear()}/${crypto.randomUUID()}.${image.ext}`;
  await uploadChecked(FAN_ART_BUCKET, path, image);
  const { error } = await getPublicKeyClient()
    .from("fan_arts")
    .insert([{ nickname: null, title: null, message: null, image_path: path, is_approved: true }]);
  if (error) {
    await removeQuietly(FAN_ART_BUCKET, path);
    throw error;
  }
  return { ok: true };
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { code?: unknown }).code === "23505");
}

export async function submitVideo(request: Request): Promise<{ ok: true }> {
  const ip = clientIp(request);
  await enforceRateLimit("video", ip);
  const form = await readForm(request, FORM_LIMIT);
  const title = requireText(form.get("title"), "제목", 1, 100);
  const month = requireInt(form.get("month"), "월", 1, 12);
  const category = form.get("category");
  if (typeof category !== "string" || !VIDEO_CATEGORIES.includes(category as VideoCategory)) {
    throw new ApiError(400, "invalid-field", "카테고리를 확인해주세요.");
  }
  const { platform, videoId } = parseSubmittedUrl(form.get("url"));
  const customThumbnail = await readImageField(form, "thumbnail", false);
  await verifyTurnstile(request, form.get("token"), "video", ip);

  const db = getPublicKeyClient();
  const { data: existing, error: dupError } = await db
    .from("videos")
    .select("id")
    .eq("platform", platform)
    .eq("video_id", videoId)
    .eq("is_approved", true)
    .limit(1);
  if (dupError) throw dupError;
  if (existing && existing.length > 0) throw new ApiError(409, "duplicate-video", "이미 등록된 영상이에요.");

  const checked = await verifyVideo(platform, videoId);

  // 대표 이미지: 직접 고른 이미지 > SOOP 대표 이미지 > 없음(YouTube는 기본 썸네일 사용)
  let thumbnailPath: string | null = null;
  const image = customThumbnail ?? (platform === "soop" ? await fetchSoopImage(checked.soopImageUrl) : null);
  if (image) {
    const path = customThumbnail
      ? `custom-${crypto.randomUUID()}.${image.ext}`
      : `soop-${videoId}-${crypto.randomUUID().slice(0, 8)}.${image.ext}`;
    try {
      await uploadChecked(VIDEO_THUMBNAIL_BUCKET, path, image);
      thumbnailPath = path;
    } catch {
      thumbnailPath = null; // 썸네일 실패는 등록을 막지 않는다(기존 동작과 같음)
    }
  }

  const { error } = await db.from("videos").insert([
    {
      nickname: HIDDEN_NICKNAME_PLACEHOLDER,
      title,
      platform,
      video_url: checked.canonicalUrl,
      video_id: videoId,
      message: null,
      month,
      category,
      thumbnail_path: thumbnailPath,
      is_approved: true,
    },
  ]);
  if (error) {
    if (thumbnailPath) await removeQuietly(VIDEO_THUMBNAIL_BUCKET, thumbnailPath);
    if (isUniqueViolation(error)) throw new ApiError(409, "duplicate-video", "이미 등록된 영상이에요.");
    throw error;
  }
  return { ok: true };
}
