import { ApiError } from "./http";

/**
 * 업로드 이미지의 "실제" 형식을 파일 앞부분(매직 바이트)으로 판별한다 - 브라우저가 알려주는
 * MIME 형식이나 확장자는 믿지 않는다. JPG·PNG·WebP만, 5MB 이하만 받는다(기존 업로드 화면과 같은 기준).
 */

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export interface CheckedImage {
  bytes: Uint8Array;
  mime: "image/jpeg" | "image/png" | "image/webp";
  ext: "jpg" | "png" | "webp";
}

export function sniffImage(bytes: Uint8Array): Pick<CheckedImage, "mime" | "ext"> | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

export function checkImageBytes(bytes: Uint8Array): CheckedImage {
  if (bytes.byteLength === 0) throw new ApiError(400, "image-required", "이미지를 선택해주세요.");
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new ApiError(413, "image-too-large", "이미지는 5MB 이하만 올릴 수 있어요.");
  const kind = sniffImage(bytes);
  if (!kind) throw new ApiError(415, "image-type", "JPG · PNG · WebP 이미지만 올릴 수 있어요.");
  return { bytes, ...kind };
}

/** 폼의 파일 칸을 읽어 검사한다. required=false이고 비어 있으면 null. */
export async function readImageField(form: FormData, name: string, required: boolean): Promise<CheckedImage | null> {
  const value = form.get(name);
  if (!(value instanceof Blob) || value.size === 0) {
    if (required) throw new ApiError(400, "image-required", "이미지를 선택해주세요.");
    return null;
  }
  if (value.size > MAX_UPLOAD_BYTES) throw new ApiError(413, "image-too-large", "이미지는 5MB 이하만 올릴 수 있어요.");
  return checkImageBytes(new Uint8Array(await value.arrayBuffer()));
}
