"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { useInstantMotion } from "@/lib/useInstantMotion";
import { getFanArtImageUrl, getFanArtThumb } from "@/lib/fanArt";
import type { FanArt } from "@/lib/types";

interface FanArtCardProps {
  art: FanArt;
  /** 전시 번호(목록 순서 1부터). 명패에 No.로 표시한다. */
  number: number;
  delay?: number;
  /** eager: 즉시+높은 우선순위, high: lazy 유지+높은 우선순위, lazy: 기존 그대로 (FanArtGallery 참고) */
  loadPriority?: "eager" | "high" | "lazy";
  /** 누른 작품 액자의 화면 위치를 넘긴다 - 확대 감상이 이 자리에서부터 커진다. */
  onOpen: (origin: DOMRect) => void;
}

/** 작품 번호 - 두 자리로 맞춘다(No. 07). */
export function formatArtNumber(n: number) {
  return `No. ${String(n).padStart(2, "0")}`;
}

/**
 * 전시 작품 한 점 - 어두운 매트를 두른 액자 안에 원본 비율 그대로(자르지 않고) 걸고, 아래에 명패를 단다.
 * 화면에 들어오면 위에서 은은한 조명이 켜지며 작품이 서서히 밝아진다(점등 - 깜빡임 없이 한 번).
 * 그림 자체에는 확대·색 보정을 하지 않는다(점등 중의 밝기 변화는 끝나면 원래 그대로).
 * 목록은 가벼운 썸네일을 쓰고, 썸네일이 없거나 못 불러오면 원본으로 대신한다.
 */
export default function FanArtCard({ art, number, delay = 0, loadPriority = "lazy", onOpen }: FanArtCardProps) {
  const instant = useInstantMotion();
  const thumb = getFanArtThumb(art.id);
  const original = getFanArtImageUrl(art.image_path);
  const [src, setSrc] = useState(thumb?.src ?? original);
  const [hasError, setHasError] = useState(false);
  const title = art.title?.trim();
  const nickname = art.nickname?.trim();
  const lightDelay = delay + 0.25;

  return (
    <motion.figure
      data-fanart-card
      data-fanart-id={art.id}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={instant ? { duration: 0 } : { duration: 0.9, ease: "easeOut", delay }}
      className="relative"
    >
      {/* 벽에 떨어지는 조명 - 액자 위쪽에서 아래로 은은하게 번진다. */}
      <motion.span
        aria-hidden
        className="pointer-events-none absolute -inset-x-5 -top-10 h-[85%] bg-[radial-gradient(ellipse_50%_65%_at_50%_22%,rgba(255,232,186,0.14),rgba(255,232,186,0.04)_55%,transparent_80%)] [mask-image:linear-gradient(to_bottom,transparent,black_30%)]"
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: true, margin: "-60px" }}
        transition={instant ? { duration: 0 } : { duration: 1.6, ease: "easeInOut", delay: lightDelay }}
      />

      <button
        type="button"
        data-fanart-frame
        onClick={(e) => onOpen(e.currentTarget.getBoundingClientRect())}
        aria-label={`${formatArtNumber(number)}${title ? ` ${title}` : ""}${nickname ? `, ${nickname}` : ""} 크게 보기`}
        className="group relative block w-full bg-[#0d0c12] p-2 shadow-[0_18px_36px_-14px_rgba(0,0,0,0.9)] outline-none ring-1 ring-star/15 transition-[transform,box-shadow] duration-500 ease-out hover:-translate-y-0.5 hover:shadow-[0_26px_48px_-16px_rgba(0,0,0,0.95),0_0_28px_-10px_rgba(255,226,160,0.35)] focus-visible:ring-pink/60 sm:p-3"
      >
        <span className="block ring-1 ring-white/[0.06]">
          {hasError ? (
            <span className="flex aspect-square w-full flex-col items-center justify-center gap-2 text-star/50">
              <span className="text-2xl">✦</span>
              <span className="text-[11px] tracking-[0.15em] text-text-soft/50">이미지를 불러올 수 없습니다</span>
            </span>
          ) : (
            <motion.img
              src={src}
              alt={title ? `팬아트 「${title}」` : "팬아트"}
              width={thumb?.width}
              height={thumb?.height}
              loading={loadPriority === "eager" ? "eager" : "lazy"}
              fetchPriority={loadPriority === "lazy" ? "auto" : "high"}
              decoding="async"
              onError={() => (src !== original ? setSrc(original) : setHasError(true))}
              style={thumb ? { aspectRatio: `${thumb.width} / ${thumb.height}` } : undefined}
              initial={{ filter: "brightness(0.45)" }}
              whileInView={{ filter: "brightness(1)" }}
              viewport={{ once: true, margin: "-60px" }}
              transition={instant ? { duration: 0 } : { duration: 1.6, ease: "easeInOut", delay: lightDelay }}
              className="block h-auto w-full"
            />
          )}
        </span>
      </button>

      {/* 명패 */}
      <figcaption className="mx-auto mt-3 flex w-fit max-w-full flex-col items-center gap-0.5 border border-star/20 bg-gradient-to-b from-[#221d14] to-[#14110b] px-3 py-1.5 text-center shadow-[inset_0_1px_0_rgba(255,230,170,0.12),0_4px_10px_-4px_rgba(0,0,0,0.8)] sm:px-4">
        <span className="font-display text-[9px] tracking-[0.3em] text-star/70 sm:text-[10px]">{formatArtNumber(number)}</span>
        {title && <span className="font-serif-kr max-w-full truncate text-xs text-text sm:text-sm">{title}</span>}
        {nickname && <span className="max-w-full truncate text-[10px] tracking-[0.08em] text-text-soft sm:text-[11px]">{nickname}</span>}
      </figcaption>
    </motion.figure>
  );
}
