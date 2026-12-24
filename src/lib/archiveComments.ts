import { isSupabaseConfigured, supabase } from "./supabase";
import { SupabaseNotConfiguredError } from "./letters";
import type { ArchiveComment } from "./types";
import { callApi } from "./apiClient";

const ARCHIVE_COMMENT_COLUMNS = "id,archive_id,comment,created_at,updated_at";

/** 등록된 모든 "그날의 기록" 코멘트를 archive_id를 key로 하는 Map으로 한 번에 가져온다. */
export async function fetchArchiveComments(): Promise<Map<string, ArchiveComment>> {
  if (!isSupabaseConfigured) throw new SupabaseNotConfiguredError();

  const { data, error } = await supabase.from("archive_comments").select(ARCHIVE_COMMENT_COLUMNS);
  if (error) throw error;

  const map = new Map<string, ArchiveComment>();
  for (const row of (data ?? []) as unknown as ArchiveComment[]) {
    map.set(row.archive_id, row);
  }
  return map;
}

/**
 * 특정 archive_id 하나의 "그날의 기록" 코멘트만 가져온다("랜덤 추억 열기"처럼 방송
 * 기록 하나만 보여줄 때 전체 Map을 불러올 필요가 없다). 없으면 null.
 */
export async function fetchArchiveCommentById(archiveId: string): Promise<ArchiveComment | null> {
  if (!isSupabaseConfigured) throw new SupabaseNotConfiguredError();

  const { data, error } = await supabase
    .from("archive_comments")
    .select(ARCHIVE_COMMENT_COLUMNS)
    .eq("archive_id", archiveId)
    .maybeSingle();

  if (error) throw error;
  return (data as unknown as ArchiveComment) ?? null;
}

/** 아직 코멘트가 없는 방송 기록에 새로 등록한다(관리자 서버 API). 항목당 1개(archive_id unique). */
export async function createArchiveComment(
  archiveId: string,
  comment: string
): Promise<ArchiveComment> {
  return callApi<ArchiveComment>("/api/admin/archive-comment-create", { archiveId, comment });
}

/** 기존 코멘트 내용을 수정한다. */
export async function updateArchiveComment(
  archiveId: string,
  comment: string
): Promise<ArchiveComment> {
  return callApi<ArchiveComment>("/api/admin/archive-comment-update", { archiveId, comment });
}

/** 코멘트를 삭제한다. 실제로 삭제된 행이 없으면 서버가 실패로 돌려준다. */
export async function deleteArchiveComment(archiveId: string): Promise<void> {
  await callApi("/api/admin/archive-comment-delete", { archiveId });
}
