"use client";

import { motion } from "framer-motion";
import type { ArchiveItem } from "@/data/archive";
import type { ArchiveComment, ArchiveImage } from "@/lib/types";
import ArchivePhotoSlot from "./ArchivePhotoSlot";
import ArchiveMemoryNote from "./ArchiveMemoryNote";
import { useSiteMode } from "@/context/SiteModeContext";
import { useIsAdmin } from "@/lib/useIsAdmin";

interface ArchiveCardProps {
  item: ArchiveItem;
  image: ArchiveImage | undefined;
  isUploading: boolean;
  comment: ArchiveComment | undefined;
  onAddPhoto: () => void;
  onOpenPhoto: () => void;
  onSaveComment: (text: string) => Promise<void>;
  onDeleteComment: () => Promise<void>;
  /** 제작용 기록 수정/삭제. */
  onEditEntry: () => void;
  onDeleteEntry: () => void;
}

export default function ArchiveCard({
  item,
  image,
  isUploading,
  comment,
  onAddPhoto,
  onOpenPhoto,
  onSaveComment,
  onDeleteComment,
  onEditEntry,
  onDeleteEntry,
}: ArchiveCardProps) {
  const { isContributeMode } = useSiteMode();
  const isAdmin = useIsAdmin();

  return (
    <motion.div
      initial={{ opacity: 0, y: 14, scale: 0.98 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.7, ease: "easeOut" }}
      // 성능: 화면 밖 카드는 배치·그리기를 건너뛴다(content-visibility). 116개 카드의 한글 글자 배치를 진입 때 한꺼번에
      // 하지 않고 화면 가까이 올 때 하나씩 한다. 높이는 실측 중간값(모바일 460px, PC 270px)으로 자리만 잡고, 한 번 그려진 뒤에는
      // 실제 높이를 기억한다(auto). 모양·애니메이션은 그대로다. 월 바로가기 때는 모두 그린다(ArchiveContent 참고).
      className="flex flex-col gap-3 border-b border-white/10 py-5 [content-visibility:auto] [contain-intrinsic-size:auto_460px] [overflow-clip-margin:8px] sm:py-6 sm:[contain-intrinsic-size:auto_270px] [html[data-archive-full]_&]:[content-visibility:visible]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-6">
        <div className="order-1 flex shrink-0 flex-col gap-1 sm:w-40 md:w-44">
          <span className="font-display text-sm tracking-[0.1em] text-star sm:text-base">
            {item.date}
          </span>
          {item.uncertain && (
            <span className="text-[10px] tracking-[0.05em] text-text-soft/50">
              ※ 다시보기 기준
            </span>
          )}
        </div>

        <div className="order-2 shrink-0 sm:order-3">
          <ArchivePhotoSlot
            image={image}
            alt={`${item.title} 대표 이미지`}
            isUploading={isUploading}
            onAddPhoto={onAddPhoto}
            onOpenPhoto={onOpenPhoto}
          />
        </div>

        <div className="order-3 flex min-w-0 flex-1 flex-col gap-2 break-keep [overflow-wrap:anywhere] sm:order-2">
          <h3 className="font-serif-kr text-lg text-text sm:text-xl">{item.title}</h3>
          {item.description && (
            <p className="text-sm text-text-soft sm:text-base">{item.description}</p>
          )}
          {item.tags && item.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {item.tags.map((tag) => (
                <span
                  key={tag}
                  className="border border-star/20 px-2 py-0.5 text-[11px] tracking-[0.05em] text-text-soft"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <ArchiveMemoryNote comment={comment} onSave={onSaveComment} onDelete={onDeleteComment} />

      {/* 제작용 기록 수정/삭제 - 관리자(표시 쿠키)에게만 보이고, 실제 처리는 관리자 세션을 확인하는 서버 API가 한다. */}
      {isAdmin && (
      <div className="flex justify-end gap-3 pt-1">
        <button
          type="button"
          onClick={onEditEntry}
          className="text-[10px] tracking-[0.1em] text-text-soft/40 transition-colors hover:text-star"
        >
          [ 수정 ]
        </button>
        {/* 운영 테스트 전용 구분: 삭제는 관리자 화면에서만 보인다. */}
        {!isContributeMode && (
          <button
            type="button"
            onClick={onDeleteEntry}
            className="text-[10px] tracking-[0.1em] text-text-soft/40 transition-colors hover:text-pink"
          >
            [ 삭제 ]
          </button>
        )}
      </div>
      )}
    </motion.div>
  );
}
