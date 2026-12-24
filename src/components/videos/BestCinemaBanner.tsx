"use client";

import { useMemo, useState } from "react";
import { resolveVideoThumbnail } from "@/lib/videoPlatform";
import type { VideoItem } from "@/lib/types";

/** 발표 전 배너에 깔 썸네일 수 - 순위와 무관하게 달마다 한 편씩 고른다(결과를 미리 드러내지 않는다). */
const STRIP_COUNT = 5;

/**
 * BEST 섹션 머리의 시네마틱 배너 - 이미 있는 영상 썸네일만 쓴다(iframe·영상 미리 받기 없음).
 * 발표 전에는 여러 달의 썸네일이 필름처럼 나란히 어둡게 깔리고, 시상식을 본 뒤에는 1위 영상의
 * 썸네일 한 장이 스크린 가득 깔린다. 위아래 검은 레터박스와 가장자리 그늘로 상영관 느낌을 낸다.
 * 첫 장만 바로 받고 나머지는 lazy - 흐림 효과 없이 그라데이션만 쓴다.
 */
export default function BestCinemaBanner({
  videos,
  featured,
}: {
  videos: VideoItem[];
  /** 시상식 완료 후 1위 영상 - 있으면 그 썸네일 한 장으로 배너를 채운다. */
  featured: VideoItem | null;
}) {
  const strip = useMemo(() => {
    const seen = new Set<number>();
    const picked: string[] = [];
    for (const v of videos) {
      if (picked.length >= STRIP_COUNT) break;
      if (seen.has(v.month)) continue;
      const src = resolveVideoThumbnail(v);
      if (!src) continue;
      seen.add(v.month);
      picked.push(src);
    }
    return picked;
  }, [videos]);

  const featuredSrc = featured ? resolveVideoThumbnail(featured) : null;
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const markBroken = (src: string) => setBroken((prev) => new Set(prev).add(src));

  const frames = featuredSrc ? [featuredSrc] : strip;
  const visible = frames.filter((src) => !broken.has(src));

  return (
    <div className="relative mx-auto w-full max-w-5xl overflow-hidden bg-black ring-1 ring-white/10 sm:aspect-[21/9]">
      {/* 썸네일 층 */}
      <div aria-hidden className="absolute inset-0 flex">
        {visible.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- 외부 플랫폼 썸네일이라 next/image 대상이 아님
          <img
            key={src}
            src={src}
            alt=""
            loading={i === 0 ? "eager" : "lazy"}
            decoding="async"
            onError={() => markBroken(src)}
            className={`h-full min-w-0 flex-1 object-cover ${
              featuredSrc ? "opacity-70" : "opacity-45 saturate-[0.7]"
            } ${i > 0 ? "border-l border-black/80" : ""} ${!featuredSrc && i >= 3 ? "hidden sm:block" : ""}`}
          />
        ))}
      </div>

      {/* 상영관 그늘: 가운데 글씨가 읽히도록 가장자리와 아래를 어둡게 */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(5,5,8,0.35)_0%,rgba(5,5,8,0.78)_62%,rgba(5,5,8,0.96)_100%)]"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-[linear-gradient(to_top,rgba(5,5,8,0.9),transparent)]"
      />
      {/* 위아래 레터박스 */}
      <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[7%] min-h-3 bg-black" />
      <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[7%] min-h-3 bg-black" />
      {/* 스크린 위 은은한 빛줄기 */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-[12%] top-[7%] h-px bg-[linear-gradient(90deg,transparent,rgba(255,226,170,0.55),transparent)]"
      />

      <div className="relative flex h-full flex-col items-center justify-center gap-3 px-6 py-16 text-center sm:py-0">
        <span className="font-display text-xs tracking-[0.4em] text-star">2026 BEST CLIPS</span>
        <h2 className="font-display text-3xl tracking-wide text-text [text-shadow:0_2px_18px_rgba(0,0,0,0.9)] sm:text-5xl">
          BEST OF THE YEAR
        </h2>
        <p className="font-serif-kr text-text-soft [text-shadow:0_1px_10px_rgba(0,0,0,0.9)]">
          워냥이들이 뽑은 올해 최고의 순간
        </p>
        {featured && (
          <p className="mt-1 max-w-xl break-keep font-serif-kr text-sm text-star/85">
            ✦ 1위 · {featured.title}
          </p>
        )}
      </div>
    </div>
  );
}
