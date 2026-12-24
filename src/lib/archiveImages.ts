import { isSupabaseConfigured, supabase } from "./supabase";
import { SupabaseNotConfiguredError } from "./letters";
import type { ArchiveImage } from "./types";
import { callApi } from "./apiClient";

export const ARCHIVE_IMAGE_BUCKET = "archive-images";

const ARCHIVE_IMAGE_COLUMNS = "id,archive_id,image_path,created_at,updated_at";

/** 등록된 모든 Archive 대표 이미지를 archive_id를 key로 하는 Map으로 한 번에 가져온다. */
export async function fetchArchiveImages(): Promise<Map<string, ArchiveImage>> {
  if (!isSupabaseConfigured) throw new SupabaseNotConfiguredError();

  const { data, error } = await supabase.from("archive_images").select(ARCHIVE_IMAGE_COLUMNS);
  if (error) throw error;

  const map = new Map<string, ArchiveImage>();
  for (const row of (data ?? []) as unknown as ArchiveImage[]) {
    map.set(row.archive_id, row);
  }
  return map;
}

/** image_path로부터 Storage 공개 URL을 계산한다. */
export function getArchiveImageUrl(imagePath: string): string {
  return supabase.storage.from(ARCHIVE_IMAGE_BUCKET).getPublicUrl(imagePath).data.publicUrl;
}

/**
 * 특정 archive_id 하나의 대표 이미지만 가져온다("랜덤 추억 열기"처럼 방송 기록
 * 하나만 보여줄 때 전체 Map을 불러올 필요가 없다). 없으면 null.
 */
export async function fetchArchiveImageById(archiveId: string): Promise<ArchiveImage | null> {
  if (!isSupabaseConfigured) throw new SupabaseNotConfiguredError();

  const { data, error } = await supabase
    .from("archive_images")
    .select(ARCHIVE_IMAGE_COLUMNS)
    .eq("archive_id", archiveId)
    .maybeSingle();

  if (error) throw error;
  return (data as unknown as ArchiveImage) ?? null;
}

function imageForm(fields: Record<string, string | number>, image: Blob): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, String(v));
  form.set("image", image, "image.webp");
  return form;
}

interface UploadArchiveImageInput {
  archiveId: string;
  month: number;
  image: Blob;
}

/**
 * 아직 대표 이미지가 없는 방송 기록에 이미지를 새로 등록한다(관리자 서버 API).
 * 서버가 이미지 형식·크기를 검사하고, DB 저장이 실패하면 올린 파일을 정리한다.
 */
export async function uploadArchiveImage(input: UploadArchiveImageInput): Promise<ArchiveImage> {
  return callApi<ArchiveImage>(
    "/api/admin/archive-image-upload",
    imageForm({ archiveId: input.archiveId, month: input.month }, input.image)
  );
}

interface ReplaceArchiveImageInput {
  existing: Pick<ArchiveImage, "archive_id" | "image_path">;
  month: number;
  image: Blob;
}

/**
 * 이미 대표 이미지가 있는 기록의 사진을 교체한다. 서버가 새 이미지 업로드 -> image_path 변경 ->
 * 기존 파일 정리 순서로 처리한다(지울 옛 파일 경로는 서버가 DB에서 다시 읽는다).
 */
export async function replaceArchiveImage(input: ReplaceArchiveImageInput): Promise<ArchiveImage> {
  return callApi<ArchiveImage>(
    "/api/admin/archive-image-replace",
    imageForm({ archiveId: input.existing.archive_id, month: input.month }, input.image)
  );
}

/** 대표 이미지를 삭제한다. 서버가 Storage 파일 -> DB 행 순서로 지운다. */
export async function deleteArchiveImage(
  image: Pick<ArchiveImage, "archive_id" | "image_path">
): Promise<void> {
  await callApi("/api/admin/archive-image-delete", { archiveId: image.archive_id });
}
