"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { getFanArtImageUrl } from "@/lib/fanArt";
import type { FanArt } from "@/lib/types";

interface FanArtCardProps {
  art: FanArt;
  delay?: number;
  /** eager: 즉시+높은 우선순위, high: lazy 유지+높은 우선순위, lazy: 기존 그대로 (FanArtGallery 참고) */
  loadPriority?: "eager" | "high" | "lazy";
  /** 누른 카드의 화면 위치를 넘긴다 - 확대 보기가 이 자리에서부터 커진다. */
  onOpen: (origin: DOMRect) => void;
}

/** 목록의 팬아트 카드는 이미지만 보여준다(작가명·작품명은 확대 보기에서 그림 아래에 보여준다). */
export default function FanArtCard({ art, delay = 0, loadPriority = "lazy", onOpen }: FanArtCardProps) {
  const [hasError, setHasError] = useState(false);

  return (
    <motion.button
      type="button"
      data-fanart-card
      onClick={(e) => onOpen(e.currentTarget.getBoundingClientRect())}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.8, ease: "easeOut", delay }}
      className="group relative block aspect-square w-full overflow-hidden border border-white/10 bg-bg-soft/50 focus:outline-none focus-visible:border-pink/50"
    >
      {hasError ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-star/50">
          <span className="text-2xl">✦</span>
          <span className="text-[11px] tracking-[0.15em] text-text-soft/50">
            이미지를 불러올 수 없습니다
          </span>
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- 사용자 업로드 이미지(Supabase Storage) 썸네일
        <img
          src={getFanArtImageUrl(art.image_path)}
          alt="팬아트"
          loading={loadPriority === "eager" ? "eager" : "lazy"}
          fetchPriority={loadPriority === "lazy" ? "auto" : "high"}
          onError={() => setHasError(true)}
          className="block h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.05]"
        />
      )}
    </motion.button>
  );
}
