"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { getPlatformBadge, getVideoEmbedUrl, resolveVideoThumbnail } from "@/lib/videoPlatform";
import { usePauseMusicWhile } from "@/context/MusicContext";
import { shouldUseSoopPopup, soopStopPlayback, useSoopPopupPlayer } from "./SoopPopupPlayer";
import { useInstantMotion } from "@/lib/useInstantMotion";
import { getCategoryLabel } from "@/lib/videoCategory";
import { VIDEO_VOTING_ENABLED } from "@/lib/constants";
import VoteButton from "./VoteButton";
import type { VideoItem } from "@/lib/types";

interface BestClipCardProps {
  video: VideoItem;
  rank: 1 | 2 | 3;
  onOpen: () => void;
  /** false면 VIDEO_VOTING_ENABLED와 무관하게 투표 버튼을 절대 보여주지 않는다.
   * 시상식 발표가 끝난 뒤의 BEST #1~#3 "최종 결과" 카드는 투표 대상이 아니라
   * 이미 선정이 끝난 결과라서, 관리자 Full Preview처럼 기본 사이트 모드와
   * 실제 화면 모드가 다를 수 있는 상황에서도 투표 UI가 절대 새어 나오면 안
   * 된다 - 기본값은 true(기존 동작 유지). */
  showVoteButton?: boolean;
  /** true면 썸네일을 포스터로 보여주고, 재생 버튼을 누르면 같은 자리에서 포스터가 걷히며 영상이 시작된다
   * (임베드가 없는 플랫폼이면 기존처럼 확대 보기 모달을 연다). */
  inlinePlay?: boolean;
}

/** 같은 자리 재생용 임베드 주소 - 기존 모달과 같은 주소에 자동 재생만 더한다(재생 버튼을 눌렀을 때만 만든다). */
function inlineEmbedUrl(video: VideoItem): string | null {
  const base = getVideoEmbedUrl(video.platform, video.video_id);
  if (!base) return null;
  return video.platform === "youtube" ? `${base}?autoplay=1&playsinline=1` : `${base}?autoPlay=true&mutePlay=false`;
}

export default function BestClipCard({ video, rank, onOpen, showVoteButton = true, inlinePlay = false }: BestClipCardProps) {
  const [hasError, setHasError] = useState(false);
  const thumbnail = resolveVideoThumbnail(video);
  const isLarge = rank === 1;
  const instant = useInstantMotion();
  const [playing, setPlaying] = useState(false);
  const embedUrl = inlinePlay ? inlineEmbedUrl(video) : null;
  // 기존 영상 모달과 같은 방식: 재생하는 동안 BGM을 잠시 멈추고, 멈추면(또는 페이지를 떠나면) 되돌린다.
  usePauseMusicWhile(playing, { outMs: 900, inMs: 1400 });
  const soopPopup = useSoopPopupPlayer();

  function openModal() {
    setPlaying(false);
    onOpen();
  }

  function playInline() {
    // 무대 모드 SOOP은 제자리 재생 대신 공식 플레이어 팝업(퀵뷰 로그인 유지)
    if (shouldUseSoopPopup(video)) {
      soopPopup.open(video);
      return;
    }
    if (!embedUrl) {
      onOpen();
      return;
    }
    soopStopPlayback(); // SOOP 재생 창과 겹쳐 두 소리가 나지 않게
    setPlaying(true);
  }
  // 반대로 SOOP 재생 창이 재생을 시작하면 이 카드의 제자리 재생은 멈춘다.
  if (playing && soopPopup.state?.status === "playing") setPlaying(false);

  const thumbnailBox = (
    <>
      {thumbnail && !hasError ? (
        // eslint-disable-next-line @next/next/no-img-element -- 외부 플랫폼 썸네일이라 next/image 대상이 아님
        <img
          src={thumbnail}
          alt={video.title}
          loading="lazy"
          onError={() => setHasError(true)}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-star/50">
          <span className="text-2xl">▶</span>
          <span className="text-[11px] tracking-[0.15em] text-text-soft/50">{getPlatformBadge(video.platform)}</span>
        </div>
      )}
      <span
        className={`absolute left-2 top-2 border border-star/50 bg-black/70 tracking-[0.1em] text-star ${
          isLarge ? "px-3 py-1.5 text-sm" : "px-2 py-1 text-[10px]"
        }`}
      >
        BEST #{rank}
      </span>
      <span className="absolute right-2 top-2 border border-white/20 bg-black/60 px-2 py-1 text-[10px] tracking-[0.15em] text-text-soft">
        {getPlatformBadge(video.platform)}
      </span>
    </>
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.97 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.8, ease: "easeOut", delay: (rank - 1) * 0.1 }}
      className="group flex flex-col overflow-hidden border border-star/20 bg-bg-soft/50 transition-colors hover:border-star/50"
    >
      {inlinePlay && (
        // 포스터 - 재생 버튼을 누르면 같은 자리에서 위로 걷히고 그 아래에서 영상이 시작된다.
        <div data-poster-player className="relative aspect-video w-full overflow-hidden bg-black">
          {playing && embedUrl && (
            <iframe
              data-poster-video
              src={embedUrl}
              title={video.title}
              className="absolute inset-0 h-full w-full"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
            />
          )}
          <AnimatePresence initial={false}>
            {!playing && (
              <motion.div
                key="poster"
                data-poster
                className="absolute inset-0"
                exit={
                  instant
                    ? { opacity: 0, transition: { duration: 0 } }
                    : { clipPath: "inset(0% 0% 100% 0%)", transition: { duration: 0.75, ease: [0.65, 0, 0.35, 1] } }
                }
                style={{ clipPath: "inset(0% 0% 0% 0%)" }}
              >
                {thumbnailBox}
                <span aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/20" />
                <button
                  type="button"
                  data-poster-play
                  onClick={playInline}
                  aria-label={`${video.title} 재생`}
                  className="absolute inset-0 flex items-center justify-center"
                >
                  <span className="flex h-16 w-16 items-center justify-center rounded-full border border-star/60 bg-black/55 pl-1 text-2xl text-star shadow-[0_0_30px_rgba(255,214,120,0.35)] backdrop-blur-sm transition-transform duration-300 group-hover:scale-110 sm:h-20 sm:w-20 sm:text-3xl">
                    ▶
                  </span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <button type="button" onClick={openModal} className="flex flex-col text-left">
        {!inlinePlay && (
        <div className="relative aspect-video w-full overflow-hidden bg-bg-soft">
          {thumbnailBox}

          <span
            aria-hidden
            className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/50 text-xl text-text">
              ▶
            </span>
          </span>
        </div>
        )}

        <div className={`flex flex-col gap-1 px-4 ${isLarge ? "py-5" : "py-3"}`}>
          <span className="text-[10px] tracking-[0.1em] text-text-soft/60">
            {getCategoryLabel(video.category)}
          </span>
          <p className={`font-serif-kr break-keep text-text ${isLarge ? "text-lg sm:text-2xl" : "text-sm sm:text-base"}`}>
            {video.title}
          </p>
        </div>
      </button>

      {showVoteButton && VIDEO_VOTING_ENABLED && (
        <div className={`px-4 ${isLarge ? "pb-5" : "pb-3"}`}>
          <VoteButton videoId={video.id} />
        </div>
      )}
      {soopPopup.layer}
    </motion.div>
  );
}
