"use client";

import { useEffect, useRef } from "react";
import { motion, useInView, type Variants } from "framer-motion";
import type { TimelineMonthData, TimelineImageRow } from "@/lib/types";
import { useInstantMotion } from "@/lib/useInstantMotion";
import { getSmallImageSlots, getTimelineImageUrl, getVisibleSmallImages } from "@/lib/timelineImages";
import TimelineImage from "./TimelineImage";
import { useSiteMode } from "@/context/SiteModeContext";
import { SITE_EDIT_DELETE_ENABLED, useIsAdmin } from "@/lib/useIsAdmin";

interface TimelineMonthProps {
  data: TimelineMonthData;
  align: "left" | "right";
  coverImage: TimelineImageRow | undefined;
  isUploadingCover: boolean;
  onAddCoverPhoto: () => void;
  onDeleteCoverPhoto: () => void;
  smallImages: TimelineImageRow[];
  uploadingSmallSlot: number | null;
  /** 다른 업로드/삭제가 진행 중이면 true - 빈 칸 버튼을 모두 막아 중복 요청을 막는다. */
  isSmallSlotLocked: boolean;
  onAddSmallPhoto: (sortOrder: number) => void;
  onOpenImage: (images: string[], index: number, alt: string) => void;
  /** 이 달이 화면에 처음 들어온 순간 한 번 - 금빛 시간선을 이 달 끝까지 잇는다. */
  onReveal: (el: HTMLElement) => void;
}

/** 월 등장 기준: 화면 아래 15%를 지나 들어오면 한 번만 재생한다(기존 fadeUp과 같은 기준). */
const MONTH_VIEW = { once: true, margin: "-15% 0px" } as const;

/** 점 -> 날짜 -> 대표 장면 -> 글 순서로 부드럽게 나타난다. instant면 바로 최종 모습. */
function monthVariants(instant: boolean) {
  const t = (delay: number, duration = 0.8) => (instant ? { duration: 0 } : { delay, duration, ease: "easeOut" as const });
  const root: Variants = {
    hidden: {},
    visible: { transition: instant ? { duration: 0 } : { staggerChildren: 0.14, delayChildren: 0.15 } },
  };
  const dot: Variants = {
    hidden: { scale: 0, opacity: 0 },
    visible: { scale: 1, opacity: 1, transition: t(0, 0.5) },
  };
  const item: Variants = {
    hidden: { opacity: 0, y: 18 },
    visible: { opacity: 1, y: 0, transition: t(0) },
  };
  const scene: Variants = {
    hidden: { opacity: 0, y: 24, scale: 0.97, filter: "blur(6px)" },
    visible: { opacity: 1, y: 0, scale: 1, filter: "blur(0px)", transition: t(0, 1.1) },
  };
  return { root, dot, item, scene };
}

export default function TimelineMonth({
  data,
  align,
  coverImage,
  isUploadingCover,
  onAddCoverPhoto,
  onDeleteCoverPhoto,
  smallImages,
  uploadingSmallSlot,
  isSmallSlotLocked,
  onAddSmallPhoto,
  onOpenImage,
  onReveal,
}: TimelineMonthProps) {
  const { isContributeMode } = useSiteMode();
  const isAdmin = useIsAdmin();
  const instant = useInstantMotion();
  const v = monthVariants(instant);
  const rootRef = useRef<HTMLDivElement>(null);
  const inView = useInView(rootRef, MONTH_VIEW);
  const onRevealRef = useRef(onReveal);
  useEffect(() => {
    onRevealRef.current = onReveal;
  });
  useEffect(() => {
    if (inView && rootRef.current) onRevealRef.current(rootRef.current);
  }, [inView]);
  const { month, monthLabel, date, title, description, quote, images, featured } = data;
  const cover = images[0];
  const isRight = align === "right";

  const resolvedCover = coverImage ? getTimelineImageUrl(coverImage.image_path) : cover;
  // 작은 이미지는 배열 순서가 아니라 DB의 sort_order로 칸을 정한다(1번 칸 = sort_order 1).
  // DB에 남아있을 수 있는 3번째 슬롯(과거 데이터)은 화면/모달에 끼어들지 않는다 - 데이터는
  // 지우지 않는다. 모달 순서와 모달 삭제 대상도 같은 getVisibleSmallImages 기준을 쓴다.
  const smallImageSlots = getSmallImageSlots(smallImages);
  const visibleSmallImages = getVisibleSmallImages(smallImages);
  const smallImageUrls = visibleSmallImages.map((img) => getTimelineImageUrl(img.image_path));
  const displayedImages = [resolvedCover, ...smallImageUrls];

  return (
    <motion.div
      ref={rootRef}
      data-timeline-month={month}
      variants={v.root}
      initial="hidden"
      animate={inView || instant ? "visible" : "hidden"}
      className="relative"
    >
      {/* 시간선 위의 점 - PC는 가운데, 모바일은 왼쪽 여백의 시간선 위. */}
      <motion.span
        aria-hidden
        variants={v.dot}
        className={`absolute -left-[14px] top-3 h-3 w-3 -translate-x-1/2 rounded-full md:left-1/2 ${
          featured ? "bg-pink shadow-[0_0_16px_rgba(255,217,226,0.7)]" : "bg-star shadow-[0_0_10px_rgba(255,230,167,0.5)]"
        }`}
      />

      <div className="grid gap-6 md:grid-cols-2 md:gap-x-20">
        <div
          className={`flex flex-col gap-5 ${
            isRight ? "md:col-start-2 md:text-left md:items-start" : "md:text-right md:items-end"
          }`}
        >
          {featured && (
            <motion.span variants={v.item} className="font-display text-[11px] tracking-[0.3em] text-pink">
              ✦ FEATURED MONTH
            </motion.span>
          )}

          <motion.div variants={v.item} className={`flex items-baseline gap-3 ${isRight ? "" : "md:flex-row-reverse"}`}>
            <span
              className={`font-display text-4xl sm:text-5xl ${
                featured ? "text-pink/70" : "text-text-soft/30"
              }`}
            >
              {String(month).padStart(2, "0")}
            </span>
            <div className={`flex flex-col ${isRight ? "" : "md:items-end"}`}>
              <span className="font-display text-sm tracking-[0.3em] text-star">
                {monthLabel}
              </span>
              <span className="text-xs text-text-soft">{date}</span>
            </div>
          </motion.div>

          <motion.div
            data-timeline-scene
            variants={v.scene}
            className={`relative aspect-[4/3] w-full max-w-md ${featured ? "ring-1 ring-pink/40" : ""}`}
          >
            <TimelineImage
              key={resolvedCover}
              src={resolvedCover}
              alt={`${title} 대표 이미지`}
              onClick={() => onOpenImage(displayedImages, 0, title)}
              className="h-full w-full"
              sizes="(min-width: 768px) 45vw, 90vw"
            />
            {!isAdmin ? null : !coverImage ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddCoverPhoto();
                }}
                disabled={isUploadingCover}
                className="absolute bottom-3 right-3 border border-white/20 bg-bg/70 px-3 py-1.5 text-[11px] tracking-[0.1em] text-text-soft backdrop-blur-sm transition-colors hover:border-star hover:text-star disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isUploadingCover ? "등록하는 중..." : "[ 사진 추가 ]"}
              </button>
            ) : (
              SITE_EDIT_DELETE_ENABLED && (
              <div className="absolute bottom-3 right-3 flex gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddCoverPhoto();
                  }}
                  disabled={isUploadingCover}
                  className="border border-white/20 bg-bg/70 px-3 py-1.5 text-[11px] tracking-[0.1em] text-text-soft backdrop-blur-sm transition-colors hover:border-star hover:text-star disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isUploadingCover ? "변경하는 중..." : "[ 이미지 변경 ]"}
                </button>
                {/* 운영 테스트 전용 구분: 삭제는 관리자 화면에서만 보인다. */}
                {!isContributeMode && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCoverPhoto();
                    }}
                    disabled={isUploadingCover}
                    className="border border-pink/30 bg-bg/70 px-3 py-1.5 text-[11px] tracking-[0.1em] text-pink/80 backdrop-blur-sm transition-colors hover:border-pink hover:text-pink disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    [ 이미지 삭제 ]
                  </button>
                )}
              </div>
              )
            )}
          </motion.div>

          <motion.h3 variants={v.item} className="font-serif-kr break-keep text-xl text-text sm:text-2xl">{title}</motion.h3>
          <motion.p variants={v.item} className="max-w-md break-keep text-sm text-text-soft sm:text-base">{description}</motion.p>
          <motion.p variants={v.item} className="font-serif-kr max-w-md break-keep text-sm text-pink/90 italic">“{quote}”</motion.p>

          <motion.div variants={v.item} className={`grid w-full max-w-md grid-cols-2 gap-3 ${isRight ? "" : "md:justify-items-end"}`}>
            {smallImageSlots.map((image, i) => {
              const sortOrder = i + 1;
              const isUploading = uploadingSmallSlot === sortOrder;

              if (image) {
                // 모달에서는 대표 이미지(0) 다음에 "보이는" 작은 이미지가 칸 순서대로 이어진다.
                const modalIndex = visibleSmallImages.indexOf(image) + 1;
                return (
                  <TimelineImage
                    key={image.id}
                    src={smallImageUrls[modalIndex - 1]}
                    alt={`${title} 작은 이미지 ${sortOrder}`}
                    onClick={() => onOpenImage(displayedImages, modalIndex, title)}
                    className="aspect-video w-full"
                    sizes="45vw"
                  />
                );
              }

              // 빈 칸의 사진 추가(등록)는 관리자 화면에서만 - 일반 방문자에게는 칸을 그리지 않는다.
              if (!isAdmin) return null;
              return (
                <button
                  key={`empty-${sortOrder}`}
                  type="button"
                  onClick={() => onAddSmallPhoto(sortOrder)}
                  disabled={isUploading || isSmallSlotLocked}
                  className="flex aspect-video w-full items-center justify-center bg-bg-soft text-[10px] tracking-[0.1em] text-text-soft/50 transition-colors hover:text-star disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isUploading ? "등록 중..." : "[ + 사진 추가 ]"}
                </button>
              );
            })}
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
}
