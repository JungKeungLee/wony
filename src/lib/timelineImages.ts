import { isSupabaseConfigured, supabase } from "./supabase";
import { SupabaseNotConfiguredError } from "./letters";
import type { TimelineImageRow } from "./types";
import { callApi, ApiRequestError } from "./apiClient";

export const TIMELINE_IMAGE_BUCKET = "timeline-images";

/** 화면에 보이는 작은 이미지 칸 수. DB check 제약은 1~3을 허용하지만 화면은 1~2만 쓴다. */
export const TIMELINE_SMALL_IMAGE_SLOTS = 2;

/**
 * 작은 이미지 칸 배치의 유일한 기준. 배열 순서가 아니라 DB의 sort_order로 칸을 정한다
 * (index 0 = 1번 칸). 예전에는 배열 순서대로 채워서, 1번 칸을 지우면 2번 이미지가 1번
 * 칸으로 당겨 보이고 "비어 보이는" 2번 칸에 등록하면 unique 제약 오류가 났다.
 * 화면 칸, 모달 표시 순서, 모달 삭제 대상이 모두 이 함수 결과를 쓴다.
 */
export function getSmallImageSlots(rows: readonly TimelineImageRow[]): (TimelineImageRow | undefined)[] {
  return Array.from({ length: TIMELINE_SMALL_IMAGE_SLOTS }, (_, i) =>
    rows.find((row) => !row.is_cover && row.sort_order === i + 1)
  );
}

/** 화면에 실제로 보이는 작은 이미지(1번 칸 -> 2번 칸 순서). 모달 index 1부터 이 순서와 같다. */
export function getVisibleSmallImages(rows: readonly TimelineImageRow[]): TimelineImageRow[] {
  return getSmallImageSlots(rows).filter((row): row is TimelineImageRow => row !== undefined);
}

/** 이미 사진이 있는 칸에 등록하려 했을 때. 화면 목록을 다시 불러와 DB와 맞추는 신호로 쓴다. */
export class TimelineSlotOccupiedError extends Error {
  constructor() {
    super("이미 사진이 등록된 칸입니다. 최신 목록으로 다시 불러왔어요.");
    this.name = "TimelineSlotOccupiedError";
  }
}

const TIMELINE_IMAGE_COLUMNS = "id,month,image_path,is_cover,sort_order,created_at,updated_at";

/** 등록된 모든 Timeline 대표 이미지를 month를 key로 하는 Map으로 한 번에 가져온다. */
export async function fetchTimelineImages(): Promise<Map<number, TimelineImageRow>> {
  if (!isSupabaseConfigured) throw new SupabaseNotConfiguredError();

  const { data, error } = await supabase
    .from("timeline_images")
    .select(TIMELINE_IMAGE_COLUMNS)
    .eq("is_cover", true);
  if (error) throw error;

  const map = new Map<number, TimelineImageRow>();
  for (const row of (data ?? []) as unknown as TimelineImageRow[]) {
    map.set(row.month, row);
  }
  return map;
}

/**
 * 등록된 모든 Timeline 작은 이미지를 month를 key로 하는 Map으로 한 번에 가져온다.
 * 각 배열은 sort_order 오름차순으로 정렬돼 있다. 화면에는 슬롯 1~2까지만 노출되지만,
 * DB의 sort_order check 제약은 그대로 1~3을 허용하므로(완화/삭제하지 않음) 과거에
 * 등록된 3번째 슬롯 데이터가 있다면 이 Map에는 여전히 포함될 수 있다.
 */
export async function fetchTimelineSmallImages(): Promise<Map<number, TimelineImageRow[]>> {
  if (!isSupabaseConfigured) throw new SupabaseNotConfiguredError();

  const { data, error } = await supabase
    .from("timeline_images")
    .select(TIMELINE_IMAGE_COLUMNS)
    .eq("is_cover", false)
    .order("sort_order", { ascending: true });
  if (error) throw error;

  const map = new Map<number, TimelineImageRow[]>();
  for (const row of (data ?? []) as unknown as TimelineImageRow[]) {
    const list = map.get(row.month) ?? [];
    list.push(row);
    map.set(row.month, list);
  }
  return map;
}

/**
 * data/timeline.ts의 정적 placeholder 경로(/images/timeline/...) 중 실제로 배포에 포함된
 * 파일 목록 - next.config.ts가 빌드 시점에 public/images/timeline/을 읽어 넣어준다.
 * 목록에 없는 경로는 요청해봐야 404이므로(Cloudflare에서는 Worker 호출까지 발생),
 * TimelineImage/ImageModal이 요청 없이 곧바로 기존 "IMAGE SOON" 자리표시를 보여주게 한다.
 */
const SHIPPED_LOCAL_TIMELINE_IMAGES: ReadonlySet<string> = new Set(
  JSON.parse(process.env.NEXT_PUBLIC_LOCAL_TIMELINE_IMAGES ?? "[]") as string[]
);

export function isMissingLocalTimelineImage(src: string): boolean {
  return src.startsWith("/images/timeline/") && !SHIPPED_LOCAL_TIMELINE_IMAGES.has(src);
}

/** image_path로부터 Storage 공개 URL을 계산한다. */
export function getTimelineImageUrl(imagePath: string): string {
  return supabase.storage.from(TIMELINE_IMAGE_BUCKET).getPublicUrl(imagePath).data.publicUrl;
}

function imageForm(fields: Record<string, string | number>, image: Blob): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, String(v));
  form.set("image", image, "image.webp");
  return form;
}

interface UploadTimelineImageInput {
  month: number;
  image: Blob;
}

/** 아직 대표 이미지가 없는 월에 이미지를 새로 등록한다(관리자 서버 API). */
export async function uploadTimelineImage(input: UploadTimelineImageInput): Promise<TimelineImageRow> {
  return callApi<TimelineImageRow>("/api/admin/timeline-cover-upload", imageForm({ month: input.month }, input.image));
}

interface ReplaceTimelineImageInput {
  existing: Pick<TimelineImageRow, "month" | "image_path">;
  image: Blob;
}

/**
 * 이미 대표 이미지가 있는 월의 사진을 교체한다. 서버가 새 업로드 -> image_path 변경 -> 옛 파일 정리
 * 순서로 처리하며, is_cover = true 행만 바꾼다(작은 이미지에는 영향 없음).
 */
export async function replaceTimelineImage(input: ReplaceTimelineImageInput): Promise<TimelineImageRow> {
  return callApi<TimelineImageRow>(
    "/api/admin/timeline-cover-replace",
    imageForm({ month: input.existing.month }, input.image)
  );
}

/** 대표 이미지를 삭제한다. 서버가 DB 행을 먼저 지우고 실제로 지워졌을 때만 파일을 정리한다. */
export async function deleteTimelineImage(
  image: Pick<TimelineImageRow, "month" | "image_path">
): Promise<void> {
  await callApi("/api/admin/timeline-cover-delete", { month: image.month });
}

interface UploadTimelineSmallImageInput {
  month: number;
  /** 슬롯 위치 1~2 */
  sortOrder: number;
  image: Blob;
}

/**
 * 비어 있는 작은 이미지 칸(1~2)에 사진을 새로 등록한다(덮어쓰지 않음). 이미 사진이 있는 칸이면
 * 서버가 409(slot-occupied)를 돌려주고, 여기서 TimelineSlotOccupiedError로 바꿔 던진다 -
 * 호출 쪽은 안내 후 목록을 다시 불러온다.
 */
export async function uploadTimelineSmallImage(
  input: UploadTimelineSmallImageInput
): Promise<TimelineImageRow> {
  try {
    return await callApi<TimelineImageRow>(
      "/api/admin/timeline-small-upload",
      imageForm({ month: input.month, sortOrder: input.sortOrder }, input.image)
    );
  } catch (err) {
    if (err instanceof ApiRequestError && err.code === "slot-occupied") throw new TimelineSlotOccupiedError();
    throw err;
  }
}

/** 작은 이미지 한 장을 고유 id로 정확히 한 건만 삭제한다. 0건 삭제는 서버가 실패로 돌려준다. */
export async function deleteTimelineSmallImage(
  image: Pick<TimelineImageRow, "id" | "image_path">
): Promise<void> {
  await callApi("/api/admin/timeline-small-delete", { id: image.id });
}
