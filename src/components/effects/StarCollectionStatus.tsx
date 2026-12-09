"use client";

import { useEffect, useId, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ALL_STAR_IDS, useStarCollection } from "@/context/StarCollectionContext";
import { useSiteMode } from "@/context/SiteModeContext";
import type { PreviewTestResetResult } from "@/lib/surpriseAccess";
import { useEscapeKey } from "@/lib/useModalBehavior";
import { GoldGradient, STAR_PIECE_POINTS, starPieceIndex } from "./starShapes";

/** 운영 미리보기 전용 "별 초기화 테스트" 결과 안내. */
const PREVIEW_TEST_MESSAGES: Record<PreviewTestResetResult, string> = {
  reset: "7/7을 초기화했어요. /surprise가 다시 잠겼습니다.",
  kept: "7개를 모두 모은 상태가 아니라 진행도를 그대로 두었어요.",
  already: "이 브라우저는 이미 테스트 초기화를 적용했어요. 다시 초기화하지 않습니다.",
  unavailable: "이 브라우저에서는 테스트 초기화를 할 수 없어요.",
};

/**
 * 별 수집 현황 - 첫 방문 때 깨졌던(그리고 7조각을 모으면 완성되는) 그 큰 별 모양 위에,
 * 실제로 모은 조각만 제자리에 금빛으로 채운다. 아직 찾지 못한 조각은 빈 윤곽으로만 그리고,
 * 어디에 있는지(어느 페이지인지)는 알려주지 않는다.
 */
export default function StarCollectionStatus({ instant, onClose }: { instant: boolean; onClose: () => void }) {
  const { collectedStars, runPreviewTestReset } = useStarCollection();
  const { isPreview } = useSiteMode();
  const [testResult, setTestResult] = useState<PreviewTestResetResult | null>(null);
  const gradId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const total = ALL_STAR_IDS.length;
  const count = collectedStars.length;
  const filled = new Set(collectedStars.map(starPieceIndex));

  useEffect(() => {
    // 포커스만 닫기 버튼으로 옮긴다(preventScroll - 뒤 페이지 스크롤은 그대로).
    closeRef.current?.focus({ preventScroll: true });
  }, []);
  useEscapeKey(true, onClose);

  const t = (delay: number, duration: number) => (instant ? { duration: 0 } : { delay, duration, ease: "easeOut" as const });
  let order = 0;

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="기억 조각 수집 현황"
      data-star-status
      initial={instant ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={t(0, 0.3)}
      onClick={onClose}
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 px-6 backdrop-blur-sm"
    >
      <motion.div
        initial={instant ? false : { opacity: 0, y: 14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={instant ? undefined : { opacity: 0, y: 8 }}
        transition={t(0.05, 0.45)}
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-sm break-keep flex-col items-center gap-5 text-center"
      >
        <span className="text-[11px] tracking-[0.3em] text-star">MEMORY PIECES</span>

        <svg
          viewBox="-4 -4 108 108"
          aria-hidden
          className="h-[min(62vw,260px)] w-[min(62vw,260px)]"
          overflow="visible"
        >
          <GoldGradient id={gradId} />
          {STAR_PIECE_POINTS.map((points, i) => {
            const has = filled.has(i);
            if (!has) {
              return (
                <polygon
                  key={i}
                  data-status-piece={i}
                  data-filled="false"
                  points={points}
                  fill="rgba(255,255,255,0.025)"
                  stroke="rgba(255,230,167,0.38)"
                  strokeWidth="0.55"
                  strokeDasharray="2 1.6"
                  strokeLinejoin="round"
                />
              );
            }
            const delay = 0.3 + order++ * 0.12;
            return (
              <motion.polygon
                key={i}
                data-status-piece={i}
                data-filled="true"
                points={points}
                fill={`url(#${gradId})`}
                stroke="#fff3c4"
                strokeWidth="0.5"
                strokeLinejoin="round"
                style={{ transformOrigin: "50% 50%", transformBox: "fill-box", filter: "drop-shadow(0 0 3px rgba(255,226,150,0.7))" }}
                initial={instant ? false : { opacity: 0, scale: 0.55 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={t(delay, 0.55)}
              />
            );
          })}
        </svg>

        <div className="flex flex-col items-center gap-2">
          <p className="font-display text-lg tracking-[0.15em] text-text">
            기억 조각 <span className="text-star">{count}</span> / {total}
          </p>
          <p className="font-serif-kr text-sm leading-relaxed text-text-soft">
            {count >= total
              ? "일곱 조각이 모두 모여 별이 완성되었습니다."
              : `아직 찾지 못한 조각이 ${total - count}개 남아 있어요.`}
          </p>
        </div>

        {isPreview && (
          <div data-star-reset-test className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => setTestResult(runPreviewTestReset())}
              className="border border-dashed border-star/50 px-5 py-2 text-[11px] tracking-[0.15em] text-star/80 transition-colors hover:border-star hover:text-star"
            >
              별 초기화 테스트
            </button>
            {testResult && (
              <p role="status" className="text-[11px] leading-relaxed text-text-soft">
                {PREVIEW_TEST_MESSAGES[testResult]}
              </p>
            )}
          </div>
        )}

        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="mt-1 border border-text-soft/40 px-7 py-2.5 text-xs tracking-[0.2em] text-text-soft transition-colors hover:border-star hover:text-star"
        >
          닫기
        </button>
      </motion.div>
    </motion.div>
  );
}
