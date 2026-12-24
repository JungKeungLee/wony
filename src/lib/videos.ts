import { isSupabaseConfigured, supabase } from "./supabase";
import { SupabaseNotConfiguredError } from "./letters";
import type { VideoInput, VideoItem } from "./types";
import { callApi } from "./apiClient";

const VIDEO_COLUMNS =
  "id,nickname,title,platform,video_url,video_id,message,month,category,best_rank,thumbnail_path,created_at";

/** 공개(is_approved = true) 상태인 영상만 최신순으로 가져온다. 관리자가 false로 내리면 여기서 제외된다. */
export async function fetchApprovedVideos(): Promise<VideoItem[]> {
  if (!isSupabaseConfigured) throw new SupabaseNotConfiguredError();

  const { data, error } = await supabase
    .from("videos")
    .select(VIDEO_COLUMNS)
    .eq("is_approved", true)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as VideoItem[];
}

export interface VideoSubmitInput {
  title: string;
  url: string;
  month: number;
  category: VideoInput["category"];
  /** 직접 고른 대표 이미지(선택). 없으면 SOOP은 서버가 대표 이미지를 가져온다. */
  thumbnail: Blob | null;
}

/**
 * 영상을 등록한다. 서버 API(/api/submit/video)가 Turnstile 확인 → URL·실제 영상 존재·중복 확인 →
 * 대표 이미지 검사·저장 → videos 저장까지 처리한다(즉시 공개). nickname/message는 서버가 기존 제약에 맞는
 * 고정값으로 채운다. 문제가 있는 영상은 관리자가 Supabase Dashboard에서 is_approved를 false로 내려 숨긴다.
 */
export async function submitVideo(input: VideoSubmitInput, turnstileToken: string): Promise<void> {
  const form = new FormData();
  form.set("title", input.title);
  form.set("url", input.url);
  form.set("month", String(input.month));
  form.set("category", input.category);
  if (input.thumbnail) form.set("thumbnail", input.thumbnail, "thumbnail.webp");
  form.set("token", turnstileToken);
  await callApi("/api/submit/video", form);
}

/**
 * 영상을 수정한다(제목/URL/플랫폼/월/카테고리/대표 썸네일). nickname/message/
 * best_rank/is_approved는 건드리지 않는다 - best_rank는 DB 트리거로도 한 번 더
 * 보호되어 있어(protect_videos_best_rank) 여기서 값을 보내더라도 무시된다.
 * RLS가 조건에 안 맞는 행을 조용히 0건 처리할 수 있으므로, 실제로 수정된 행이
 * 있는지(.select())로 성공 여부를 판단한다.
 */
export async function updateVideo(id: string, input: VideoInput): Promise<VideoItem> {
  if (!isSupabaseConfigured) throw new SupabaseNotConfiguredError();

  const { data, error } = await supabase
    .from("videos")
    .update({
      title: input.title,
      platform: input.platform,
      video_url: input.video_url,
      video_id: input.video_id,
      month: input.month,
      category: input.category,
      thumbnail_path: input.thumbnail_path,
    })
    .eq("id", id)
    .select(VIDEO_COLUMNS)
    .single();

  if (error || !data) throw error ?? new Error("영상을 수정하지 못했습니다.");
  return data as unknown as VideoItem;
}

/**
 * 영상을 삭제한다. 삭제 전 확인은 호출하는 쪽(UI)에서 처리한다.
 * RLS 정책에 막혀 0개 행이 삭제된 경우 Supabase는 에러 없이 빈 결과를 반환하므로,
 * 삭제된 행이 실제로 있는지 select("id")로 직접 확인해 "성공처럼 보이는 실패"를 막는다.
 */
export async function deleteVideo(id: string): Promise<void> {
  if (!isSupabaseConfigured) throw new SupabaseNotConfiguredError();

  const { data, error } = await supabase.from("videos").delete().eq("id", id).select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error("삭제되지 않았습니다.");
  }
}
