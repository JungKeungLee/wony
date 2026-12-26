import type { AdminOp } from "@/lib/apiPaths";
import { ApiError, readForm, readJson, requireInt, requireText } from "./http";
import { MAX_UPLOAD_BYTES, readImageField, type CheckedImage } from "./imageCheck";
import { getPublicKeyClient } from "./supabaseAdmin";

/**
 * 관리자 쓰기 작업(아카이브·타임라인). 기존 클라이언트 코드(src/lib/archive*.ts, timelineImages.ts)가
 * 하던 순서·안전장치를 서버로 옮긴 것이다. 지우거나 교체할 Storage 파일 경로는 클라이언트가 보낸 값이
 * 아니라 DB에서 다시 읽은 값만 쓴다.
 */

const ARCHIVE_ENTRY_COLUMNS = "id,archive_id,date,title,description,tags,created_at,updated_at,deleted_at";
const ARCHIVE_COMMENT_COLUMNS = "id,archive_id,comment,created_at,updated_at";
const ARCHIVE_IMAGE_COLUMNS = "id,archive_id,image_path,created_at,updated_at";
const TIMELINE_IMAGE_COLUMNS = "id,month,image_path,is_cover,sort_order,created_at,updated_at";
const ARCHIVE_BUCKET = "archive-images";
const TIMELINE_BUCKET = "timeline-images";
const FORM_LIMIT = MAX_UPLOAD_BYTES + 64 * 1024;
const ARCHIVE_ID = /^[\w.-]{1,80}$/;

const nowIso = () => new Date().toISOString();

function archiveIdOf(value: unknown): string {
  if (typeof value !== "string" || !ARCHIVE_ID.test(value)) throw new ApiError(400, "invalid-field", "기록을 찾을 수 없습니다.");
  return value;
}

function entryInput(body: Record<string, unknown>) {
  const tags = Array.isArray(body.tags) ? body.tags : [];
  if (tags.length > 20 || tags.some((t) => typeof t !== "string" || t.length > 40)) {
    throw new ApiError(400, "invalid-field", "태그를 확인해주세요.");
  }
  const description = typeof body.description === "string" ? body.description.trim().slice(0, 5000) : null;
  return {
    date: requireText(body.date, "날짜", 1, 40),
    title: requireText(body.title, "제목", 1, 200),
    description: description || null,
    tags: tags as string[],
  };
}

/** "08.26" -> "2026-08-26-a1b2c3d4" (기존 규칙 그대로) */
function generateArchiveId(date: string): string {
  const m = date.trim().match(/(\d{1,2})\.(\d{1,2})/);
  const mm = (m ? m[1] : "00").padStart(2, "0");
  const dd = (m ? m[2] : "00").padStart(2, "0");
  return `2026-${mm}-${dd}-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

function notFound(): never {
  throw new ApiError(404, "not-found", "삭제되지 않았습니다.");
}

async function upload(bucket: string, path: string, image: CheckedImage): Promise<void> {
  const { error } = await getPublicKeyClient().storage.from(bucket).upload(path, image.bytes, {
    contentType: image.mime,
    upsert: false,
  });
  if (error) throw error;
}

async function removeFile(bucket: string, path: string, context: string): Promise<void> {
  try {
    const { data, error } = await getPublicKeyClient().storage.from(bucket).remove([path]);
    if (!error && data && data.length > 0) return;
  } catch {
    // 아래 기록
  }
  console.error(`[admin] ${context}: Storage 파일이 정리되지 않았습니다. bucket=${bucket} path=${path}`);
}

// ---- 아카이브 기록 ----
async function archiveEntryCreate(request: Request) {
  const input = entryInput(await readJson(request));
  const { data, error } = await getPublicKeyClient()
    .from("archive_entries")
    .insert([{ archive_id: generateArchiveId(input.date), ...input }])
    .select(ARCHIVE_ENTRY_COLUMNS)
    .single();
  if (error || !data) throw error ?? new ApiError(500, "write-failed", "기록을 등록하지 못했습니다.");
  return data;
}

async function archiveEntryUpdate(request: Request) {
  const body = await readJson(request);
  const archiveId = archiveIdOf(body.archiveId);
  const { data, error } = await getPublicKeyClient()
    .from("archive_entries")
    .update({ ...entryInput(body), updated_at: nowIso() })
    .eq("archive_id", archiveId)
    .select(ARCHIVE_ENTRY_COLUMNS)
    .single();
  if (error || !data) throw error ?? new ApiError(500, "write-failed", "기록을 수정하지 못했습니다.");
  return data;
}

async function archiveEntryDelete(request: Request) {
  const archiveId = archiveIdOf((await readJson(request)).archiveId);
  const { data, error } = await getPublicKeyClient()
    .from("archive_entries")
    .update({ deleted_at: nowIso() })
    .eq("archive_id", archiveId)
    .is("deleted_at", null)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) notFound();
  return { ok: true };
}

// ---- 그날의 기록 코멘트 ----
async function archiveComment(request: Request, mode: "create" | "update" | "delete") {
  const body = await readJson(request);
  const archiveId = archiveIdOf(body.archiveId);
  const db = getPublicKeyClient().from("archive_comments");
  if (mode === "delete") {
    const { data, error } = await db.delete().eq("archive_id", archiveId).select("id");
    if (error) throw error;
    if (!data || data.length === 0) notFound();
    return { ok: true };
  }
  const comment = requireText(body.comment, "코멘트", 1, 2000);
  const { data, error } =
    mode === "create"
      ? await db.insert([{ archive_id: archiveId, comment }]).select(ARCHIVE_COMMENT_COLUMNS).single()
      : await db.update({ comment, updated_at: nowIso() }).eq("archive_id", archiveId).select(ARCHIVE_COMMENT_COLUMNS).single();
  if ((error as { code?: string } | null)?.code === "23505") {
    throw new ApiError(409, "already-exists", "이미 코멘트가 있습니다. 새로고침 후 수정해주세요.");
  }
  if (error || !data) throw error ?? new ApiError(500, "write-failed", "코멘트를 저장하지 못했습니다.");
  return data;
}

// ---- 아카이브 대표 이미지 ----
function archiveImagePath(month: number): string {
  return `2026/${String(month).padStart(2, "0")}/${crypto.randomUUID()}.webp`;
}

async function currentArchiveImagePath(archiveId: string): Promise<string | null> {
  const { data, error } = await getPublicKeyClient()
    .from("archive_images")
    .select("image_path")
    .eq("archive_id", archiveId)
    .maybeSingle();
  if (error) throw error;
  return (data as { image_path?: string } | null)?.image_path ?? null;
}

async function archiveImageUpload(request: Request) {
  const form = await readForm(request, FORM_LIMIT);
  const archiveId = archiveIdOf(form.get("archiveId"));
  const month = requireInt(form.get("month"), "월", 1, 12);
  const image = (await readImageField(form, "image", true))!;
  const path = archiveImagePath(month);
  await upload(ARCHIVE_BUCKET, path, image);
  const { data, error } = await getPublicKeyClient()
    .from("archive_images")
    .insert([{ archive_id: archiveId, image_path: path }])
    .select(ARCHIVE_IMAGE_COLUMNS)
    .single();
  if (error || !data) {
    await removeFile(ARCHIVE_BUCKET, path, "대표 이미지 등록 실패 후 정리");
    throw error ?? new ApiError(500, "write-failed", "이미지를 등록하지 못했습니다.");
  }
  return data;
}

async function archiveImageReplace(request: Request) {
  const form = await readForm(request, FORM_LIMIT);
  const archiveId = archiveIdOf(form.get("archiveId"));
  const month = requireInt(form.get("month"), "월", 1, 12);
  const image = (await readImageField(form, "image", true))!;
  const oldPath = await currentArchiveImagePath(archiveId);
  if (!oldPath) notFound();
  const newPath = archiveImagePath(month);
  await upload(ARCHIVE_BUCKET, newPath, image);
  const { data, error } = await getPublicKeyClient()
    .from("archive_images")
    .update({ image_path: newPath, updated_at: nowIso() })
    .eq("archive_id", archiveId)
    .select(ARCHIVE_IMAGE_COLUMNS)
    .single();
  if (error || !data) {
    await removeFile(ARCHIVE_BUCKET, newPath, "대표 이미지 교체 실패 후 정리");
    throw error ?? new ApiError(500, "write-failed", "이미지를 변경하지 못했습니다.");
  }
  await removeFile(ARCHIVE_BUCKET, oldPath, "대표 이미지 교체 후 옛 파일 정리");
  return data;
}

async function archiveImageDelete(request: Request) {
  const archiveId = archiveIdOf((await readJson(request)).archiveId);
  const path = await currentArchiveImagePath(archiveId);
  if (!path) notFound();
  // 기존 순서 유지: 파일 먼저, 그다음 행
  const { error: storageError } = await getPublicKeyClient().storage.from(ARCHIVE_BUCKET).remove([path]);
  if (storageError) throw new ApiError(500, "write-failed", "이미지를 삭제하지 못했습니다. 잠시 후 다시 시도해주세요.");
  const { data, error } = await getPublicKeyClient().from("archive_images").delete().eq("archive_id", archiveId).select("id");
  if (error) throw new ApiError(500, "write-failed", "이미지는 삭제됐지만 목록 정리에 실패했습니다. 잠시 후 다시 시도해주세요.");
  if (!data || data.length === 0) notFound();
  return { ok: true };
}

// ---- 타임라인 이미지 ----
function timelinePath(month: number): string {
  return `${String(month).padStart(2, "0")}/${crypto.randomUUID()}.webp`;
}

async function timelineCoverPath(month: number): Promise<string | null> {
  const { data, error } = await getPublicKeyClient()
    .from("timeline_images")
    .select("image_path")
    .eq("month", month)
    .eq("is_cover", true)
    .maybeSingle();
  if (error) throw error;
  return (data as { image_path?: string } | null)?.image_path ?? null;
}

async function timelineCoverUpload(request: Request) {
  const form = await readForm(request, FORM_LIMIT);
  const month = requireInt(form.get("month"), "월", 1, 12);
  const image = (await readImageField(form, "image", true))!;
  const path = timelinePath(month);
  await upload(TIMELINE_BUCKET, path, image);
  const { data, error } = await getPublicKeyClient()
    .from("timeline_images")
    .insert([{ month, image_path: path }])
    .select(TIMELINE_IMAGE_COLUMNS)
    .single();
  if (error || !data) {
    await removeFile(TIMELINE_BUCKET, path, "대표 이미지 등록 실패 후 정리");
    throw error ?? new ApiError(500, "write-failed", "이미지를 등록하지 못했습니다.");
  }
  return data;
}

async function timelineCoverReplace(request: Request) {
  const form = await readForm(request, FORM_LIMIT);
  const month = requireInt(form.get("month"), "월", 1, 12);
  const image = (await readImageField(form, "image", true))!;
  const oldPath = await timelineCoverPath(month);
  if (!oldPath) notFound();
  const newPath = timelinePath(month);
  await upload(TIMELINE_BUCKET, newPath, image);
  const { data, error } = await getPublicKeyClient()
    .from("timeline_images")
    .update({ image_path: newPath, updated_at: nowIso() })
    .eq("month", month)
    .eq("is_cover", true)
    .select(TIMELINE_IMAGE_COLUMNS)
    .single();
  if (error || !data) {
    await removeFile(TIMELINE_BUCKET, newPath, "대표 이미지 교체 실패 후 정리");
    throw error ?? new ApiError(500, "write-failed", "이미지를 변경하지 못했습니다.");
  }
  await removeFile(TIMELINE_BUCKET, oldPath, "대표 이미지 교체 후 옛 파일 정리");
  return data;
}

async function timelineCoverDelete(request: Request) {
  const month = requireInt((await readJson(request)).month, "월", 1, 12);
  const path = await timelineCoverPath(month);
  const { data, error } = await getPublicKeyClient()
    .from("timeline_images")
    .delete()
    .eq("month", month)
    .eq("is_cover", true)
    .select("id");
  if (error) throw new ApiError(500, "write-failed", "이미지를 삭제하지 못했습니다. 잠시 후 다시 시도해주세요.");
  if (!data || data.length === 0) notFound();
  if (path) await removeFile(TIMELINE_BUCKET, path, "대표 이미지 삭제 후 파일 정리");
  return { ok: true };
}

async function timelineSmallUpload(request: Request) {
  const form = await readForm(request, FORM_LIMIT);
  const month = requireInt(form.get("month"), "월", 1, 12);
  const sortOrder = requireInt(form.get("sortOrder"), "칸", 1, 2);
  const image = (await readImageField(form, "image", true))!;
  const db = getPublicKeyClient();
  const { data: occupied, error: checkError } = await db
    .from("timeline_images")
    .select("id")
    .eq("month", month)
    .eq("is_cover", false)
    .eq("sort_order", sortOrder)
    .limit(1);
  if (checkError) throw checkError;
  if (occupied && occupied.length > 0) throw new ApiError(409, "slot-occupied", "이미 다른 사진이 등록된 칸입니다.");

  const path = timelinePath(month);
  await upload(TIMELINE_BUCKET, path, image);
  const { data, error } = await db
    .from("timeline_images")
    .insert([{ month, image_path: path, is_cover: false, sort_order: sortOrder }])
    .select(TIMELINE_IMAGE_COLUMNS)
    .single();
  if (error || !data) {
    await removeFile(TIMELINE_BUCKET, path, "작은 이미지 등록 실패 후 정리");
    if ((error as { code?: string } | null)?.code === "23505") {
      throw new ApiError(409, "slot-occupied", "이미 다른 사진이 등록된 칸입니다.");
    }
    throw error ?? new ApiError(500, "write-failed", "이미지를 등록하지 못했습니다.");
  }
  return data;
}

async function timelineSmallDelete(request: Request) {
  const id = (await readJson(request)).id;
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(400, "invalid-field", "사진을 찾을 수 없습니다.");
  const db = getPublicKeyClient();
  const { data, error } = await db.from("timeline_images").delete().eq("id", id).eq("is_cover", false).select("id,image_path");
  if (error) throw new ApiError(500, "write-failed", "이미지를 삭제하지 못했습니다. 잠시 후 다시 시도해주세요.");
  if (!data || data.length === 0) notFound();
  const path = (data[0] as { image_path?: string }).image_path;
  if (path) await removeFile(TIMELINE_BUCKET, path, "작은 이미지 삭제 후 파일 정리");
  return { ok: true };
}

type Handler = (request: Request) => Promise<unknown>;

export const ADMIN_WRITE_HANDLERS: Partial<Record<AdminOp, Handler>> = {
  "archive-entry-create": archiveEntryCreate,
  "archive-entry-update": archiveEntryUpdate,
  "archive-entry-delete": archiveEntryDelete,
  "archive-comment-create": (r) => archiveComment(r, "create"),
  "archive-comment-update": (r) => archiveComment(r, "update"),
  "archive-comment-delete": (r) => archiveComment(r, "delete"),
  "archive-image-upload": archiveImageUpload,
  "archive-image-replace": archiveImageReplace,
  "archive-image-delete": archiveImageDelete,
  "timeline-cover-upload": timelineCoverUpload,
  "timeline-cover-replace": timelineCoverReplace,
  "timeline-cover-delete": timelineCoverDelete,
  "timeline-small-upload": timelineSmallUpload,
  "timeline-small-delete": timelineSmallDelete,
};
