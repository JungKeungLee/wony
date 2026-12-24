import { isSupabaseConfigured, supabase } from "./supabase";
import { SupabaseNotConfiguredError } from "./letters";
import type { ArchiveEntryInput, ArchiveEntryRow } from "./types";
import { callApi } from "./apiClient";
import type { ArchiveItem } from "@/data/archive";

const ARCHIVE_ENTRY_COLUMNS =
  "id,archive_id,date,title,description,tags,created_at,updated_at,deleted_at";

/**
 * 삭제되지 않은 ARCHIVE 기록을 모두 가져온다. 월별 그룹핑/정렬은 호출하는 쪽에서 한다.
 * soft delete된(deleted_at이 채워진) 기록은 여기서 걸러지므로, 월 목록/랜덤 추억 등
 * 이 함수를 쓰는 모든 화면에서 자동으로 숨겨진다.
 */
export async function fetchArchiveEntries(): Promise<ArchiveEntryRow[]> {
  if (!isSupabaseConfigured) throw new SupabaseNotConfiguredError();

  const { data, error } = await supabase
    .from("archive_entries")
    .select(ARCHIVE_ENTRY_COLUMNS)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return (data ?? []) as unknown as ArchiveEntryRow[];
}

/** 새 ARCHIVE 기록을 등록한다(관리자 서버 API). archive_id는 서버가 날짜 + 임의 문자열로 만든다. */
export async function createArchiveEntry(input: ArchiveEntryInput): Promise<ArchiveEntryRow> {
  return callApi<ArchiveEntryRow>("/api/admin/archive-entry-create", { ...input });
}

/** 기존 기록의 date/title/description/tags만 수정한다. archive_id는 절대 바꾸지 않는다. */
export async function updateArchiveEntry(
  archiveId: string,
  input: ArchiveEntryInput
): Promise<ArchiveEntryRow> {
  return callApi<ArchiveEntryRow>("/api/admin/archive-entry-update", { archiveId, ...input });
}

/**
 * 기록 한 건을 soft delete한다(deleted_at만 채움). 이미지·코멘트·Storage 파일은 건드리지 않으므로
 * DB에서 deleted_at을 다시 null로 되돌리면 복구된다. 실제로 갱신된 행이 없으면 서버가 실패로 돌려준다.
 */
export async function deleteArchiveEntry(archiveId: string): Promise<void> {
  await callApi("/api/admin/archive-entry-delete", { archiveId });
}

/** Supabase 행을 화면(ArchiveCard 등)에서 쓰는 ArchiveItem 모양으로 변환한다. */
export function archiveEntryToItem(row: ArchiveEntryRow): ArchiveItem {
  return {
    id: row.archive_id,
    date: row.date,
    title: row.title,
    description: row.description ?? undefined,
    tags: row.tags.length > 0 ? row.tags : undefined,
  };
}
