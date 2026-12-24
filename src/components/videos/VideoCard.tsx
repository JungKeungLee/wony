"use client";

import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { getPlatformBadge, resolveVideoThumbnail } from "@/lib/videoPlatform";
import { getCategoryLabel } from "@/lib/videoCategory";
import { VIDEO_VOTING_ENABLED } from "@/lib/constants";
import VoteButton from "./VoteButton";
import type { VideoItem } from "@/lib/types";

interface VideoCardProps {
  video: VideoItem;
  delay?: number;
  /** 누른 카드 스크린의 화면 위치를 함께 넘긴다 - 시네마 스크린이 그 자리에서 커진다. */
  onOpen: (origin: DOMRect | null) => void;
}

/**
 * 작은 상영관 스크린 모양의 영상 카드. 썸네일은 원래 밝기 그대로 보이고, 마우스를 올리면 화면이
 * 살짝 다가오며 아래 표시줄이 금빛으로 차고 뒤로 썸네일 색의 빛이 은은하게 번진다(PC 전용 -
 * 같은 썸네일 이미지를 흐리게 겹쳐 쓰므로 추가 요청이 없다). 모바일은 재생 표시를 항상 보여준다.
 */
export default function VideoCard({ video, delay = 0, onOpen }: VideoCardProps) {
  const [hasError, setHasError] = useState(false);
  const thumbnail = resolveVideoThumbnail(video);
  const screenRef = useRef<HTMLDivElement>(null);
  const showImage = Boolean(thumbnail) && !hasError;

  return (
    <motion.figure
      data-video-card
      data-video-id={video.id}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.8, ease: "easeOut", delay }}
      // 성능(모바일): 화면 밖 카드는 배치·그리기를 건너뛴다(content-visibility). 높이는 실측(390px 폭 290px)으로 자리만 잡고
      // 한 번 그려진 뒤에는 실제 높이를 기억한다. 베젤 테두리 빛(ring)·호버 이동이 잘리지 않게 그리기 여유를 둔다.
      // PC는 호버 조명이 카드 밖으로 번지므로 적용하지 않는다.
      className="group flex flex-col max-sm:[content-visibility:auto] max-sm:[contain-intrinsic-size:auto_290px] max-sm:[overflow-clip-margin:8px]"
    >
      <button
        type="button"
        onClick={() => onOpen(screenRef.current?.getBoundingClientRect() ?? null)}
        className="flex flex-col text-left"
        aria-label={`${video.title} 보기`}
      >
        <div className="relative transition-transform duration-500 ease-out group-hover:-translate-y-1">
          {/* 스크린 뒤로 번지는 썸네일 색의 빛(PC 호버 전용) */}
          {showImage && (
            // eslint-disable-next-line @next/next/no-img-element -- 같은 썸네일을 흐리게 겹친 조명 효과
            <img
              src={thumbnail!}
              alt=""
              aria-hidden
              loading="lazy"
              className="pointer-events-none absolute inset-0 hidden h-full w-full scale-105 object-cover opacity-0 blur-2xl saturate-150 transition-opacity duration-700 sm:block sm:group-hover:opacity-55"
            />
          )}

          {/* 베젤 */}
          <div className="relative bg-[#0b0a10] p-1.5 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)] ring-1 ring-white/10 transition-[box-shadow] duration-500 group-hover:ring-star/40">
            <div ref={screenRef} data-video-screen className="relative aspect-video w-full overflow-hidden bg-black">
              {showImage ? (
                // eslint-disable-next-line @next/next/no-img-element -- 외부 플랫폼 썸네일(YouTube 등)이라 next/image 대상이 아님
                <img
                  src={thumbnail!}
                  alt={video.title}
                  loading="lazy"
                  decoding="async"
                  onError={() => setHasError(true)}
                  className="h-full w-full object-cover transition-transform duration-700 ease-out sm:group-hover:scale-[1.04]"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-bg-soft text-star/50">
                  <span className="text-2xl">▶</span>
                  <span className="text-[11px] tracking-[0.15em] text-text-soft/50">{getPlatformBadge(video.platform)}</span>
                </div>
              )}

              {/* 가장자리 비네트 */}
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_62%,rgba(0,0,0,0.38))]"
              />
              {/* 아래쪽 은은한 그늘 + 상영 중 표시줄(호버 시 금빛으로 채워진다) */}
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-[linear-gradient(to_top,rgba(0,0,0,0.45),transparent)]"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left scale-x-0 bg-star/80 transition-transform duration-700 ease-out sm:group-hover:scale-x-100"
              />

              <span className="absolute left-2 top-2 border border-white/15 bg-black/55 px-2 py-0.5 font-display text-[10px] tracking-[0.2em] text-text/90 backdrop-blur-sm">
                {getPlatformBadge(video.platform)}
              </span>

              <span aria-hidden className="absolute inset-0 flex items-center justify-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full border border-star/60 bg-black/50 pl-0.5 text-lg text-star opacity-85 shadow-[0_0_24px_rgba(255,214,120,0.3)] backdrop-blur-sm transition-all duration-500 sm:scale-90 sm:opacity-0 sm:group-hover:scale-100 sm:group-hover:opacity-100">
                  ▶
                </span>
              </span>
            </div>
          </div>
        </div>

        <figcaption className="mt-3 flex flex-col gap-1 px-1">
          <span className="font-display text-[10px] tracking-[0.25em] text-star/60">
            {getCategoryLabel(video.category)}
          </span>
          <p className="font-serif-kr line-clamp-2 break-keep text-sm leading-relaxed text-text transition-colors duration-300 group-hover:text-star sm:text-base">
            {video.title}
          </p>
        </figcaption>
      </button>

      {VIDEO_VOTING_ENABLED && (
        <div className="mt-2 px-1">
          <VoteButton videoId={video.id} />
        </div>
      )}
    </motion.figure>
  );
}
