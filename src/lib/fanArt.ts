import { isSupabaseConfigured, supabase } from "./supabase";
import { SupabaseNotConfiguredError } from "./letters";
import type { FanArt } from "./types";
import { callApi } from "./apiClient";
import fanArtThumbs from "@/data/fanArtThumbs.json";

export const FAN_ART_BUCKET = "fan-art";

const FAN_ART_COLUMNS = "id,nickname,title,message,image_path,created_at";

/** 공개(is_approved = true) 상태인 팬아트만 최신순으로 가져온다. 관리자가 false로 내리면 여기서 제외된다. */
export async function fetchApprovedFanArt(): Promise<FanArt[]> {
  if (!isSupabaseConfigured) throw new SupabaseNotConfiguredError();

  const { data, error } = await supabase
    .from("fan_arts")
    .select(FAN_ART_COLUMNS)
    .eq("is_approved", true)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as FanArt[];
}

/** 목록용 썸네일(scripts/build-fan-art-thumbs.mjs가 만든다)과 원본 크기. 없으면 null - 원본으로 대신 보여준다. */
export function getFanArtThumb(id: string): { src: string; width: number; height: number } | null {
  const entry = (fanArtThumbs as Record<string, { w: number; h: number }>)[id];
  if (!entry) return null;
  return { src: `/images/fan-art-thumbs/${id}.webp`, width: entry.w, height: entry.h };
}

/** image_path로부터 Storage 공개 URL을 계산한다. */
export function getFanArtImageUrl(imagePath: string): string {
  return supabase.storage.from(FAN_ART_BUCKET).getPublicUrl(imagePath).data.publicUrl;
}

interface UploadFanArtInput {
  image: Blob;
  imageExtension: string;
}

/**
 * 팬아트를 등록한다. 서버 API(/api/submit/fan-art)가 Turnstile 확인과 실제 이미지 형식·크기 검사를 한 뒤
 * Storage 업로드와 fan_arts 저장을 함께 처리한다(저장 실패 시 서버가 파일을 정리). 즉시 공개되며,
 * 문제가 있는 작품은 관리자가 Supabase Dashboard에서 is_approved를 false로 내려 숨긴다.
 */
export async function uploadFanArt(input: UploadFanArtInput, turnstileToken: string): Promise<void> {
  const form = new FormData();
  form.set("image", input.image, `fan-art.${input.imageExtension}`);
  form.set("token", turnstileToken);
  await callApi("/api/submit/fan-art", form);
}

/**
 * 팬아트를 삭제한다. Storage의 실제 이미지를 먼저 지우고 그다음 DB row를 지워서,
 * 만에 하나 중간에 실패해도 "이미지는 남았는데 목록에 없는" 상태보다
 * "row는 남았는데 이미지가 없는(깨진 썸네일)" 상태를 피한다.
 * 삭제 전 확인은 호출하는 쪽(UI)에서 처리한다.
 */
export async function deleteFanArt(art: Pick<FanArt, "id" | "image_path">): Promise<void> {
  if (!isSupabaseConfigured) throw new SupabaseNotConfiguredError();

  const { error: storageError } = await supabase.storage
    .from(FAN_ART_BUCKET)
    .remove([art.image_path]);
  if (storageError) {
    throw new Error("이미지를 삭제하지 못했습니다. 잠시 후 다시 시도해주세요.");
  }

  const { error: deleteError } = await supabase.from("fan_arts").delete().eq("id", art.id);
  if (deleteError) {
    throw new Error(
      "이미지는 삭제됐지만 목록 정리에 실패했습니다. 잠시 후 다시 시도해주세요."
    );
  }
}
