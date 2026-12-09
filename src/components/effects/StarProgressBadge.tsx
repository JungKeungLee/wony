"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useSitePathname } from "@/lib/useSitePathname";
import { ALL_STAR_IDS, useStarCollection } from "@/context/StarCollectionContext";
import { useSiteMode } from "@/context/SiteModeContext";
import { useInstantMotion } from "@/lib/useInstantMotion";
import StarCollectionStatus from "./StarCollectionStatus";

/** 새 조각을 얻은 직후 실제 누적 개수(1~6)에 따라 보여주는 수집 멘트. 7번째는 완료 연출이 대신한다. */
export const FOUND_MESSAGES: Record<number, string> = {
  1: "첫 번째 기억을 찾았어요. 그날의 웃음이 떠오르나요?",
  2: "두 번째 기억을 찾았어요. 함께 응원하던 밤이 생각나요.",
  3: "세 번째 기억을 찾았어요. 별일 없이 이야기하던 날도 참 좋았어요.",
  4: "네 번째 기억을 찾았어요. 어느새 기억의 절반을 넘게 모았어요.",
  5: "다섯 번째 기억을 찾았어요. 함께한 순간들이 하나씩 이어지고 있어요.",
  6: "여섯 번째 기억을 찾았어요. 이제 마지막 한 조각만 남았어요.",
};

/** 수집 멘트가 떠 있는 시간(초). 이후 부드럽게 사라진다. */
const NOTICE_HOLD = 2.5;

/**
 * 첫 조각을 찾기 전에는 아무것도 보여주지 않다가, 하나라도 모으면 그때부터 작고
 * 은은한 "✦ N / 7" 카운터를 보여준다. 새 조각을 주운 직후에는 화면 하단에 진행도와
 * 수집 멘트를 잠깐 띄운다(클릭을 가로막지 않는다). SURPRISE 페이지 자체에서는 숨긴다.
 */
export default function StarProgressBadge() {
  const pathname = useSitePathname();
  const { isContributeMode } = useSiteMode();
  const { collectedStars, foundNotice, dismissFoundNotice } = useStarCollection();
  const reduced = useReducedMotion() === true;
  const instant = useInstantMotion();
  const [statusOpen, setStatusOpen] = useState(false);

  useEffect(() => {
    if (foundNotice === null) return;
    const timer = window.setTimeout(dismissFoundNotice, NOTICE_HOLD * 1000);
    return () => window.clearTimeout(timer);
  }, [foundNotice, dismissFoundNotice]);

  // contribute 모드에서는 방문자가 과거(정식 공개 전 테스트 등)에 이미 조각을
  // 모아둔 기록이 localStorage에 남아 있더라도 절대 노출하지 않는다.
  if (isContributeMode) return null;
  // 수집 현황을 연 채로 0개가 된 경우(미리보기의 별 초기화 테스트)에는 창을 그대로 둔다.
  if (pathname === "/surprise" || (collectedStars.length === 0 && !statusOpen)) return null;

  const total = ALL_STAR_IDS.length;

  return (
    <>
      {/* 누르면 수집 현황(모은 조각만 금빛으로 채운 큰 별)을 연다. */}
      <button
        type="button"
        data-star-badge
        onClick={() => setStatusOpen(true)}
        aria-haspopup="dialog"
        aria-label={`기억 조각 ${collectedStars.length} / ${total} - 수집 현황 보기`}
        className="fixed bottom-2 left-2 z-30 flex items-center gap-1.5 px-2 py-2 text-[11px] tracking-[0.15em] text-star/70 transition-colors hover:text-star"
      >
        <span aria-hidden>✦</span>
        <span>
          {collectedStars.length} / {total}
        </span>
      </button>

      <AnimatePresence>
        {statusOpen && <StarCollectionStatus key="star-status" instant={instant} onClose={() => setStatusOpen(false)} />}
      </AnimatePresence>

      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-12 z-[70] flex justify-center px-4 sm:bottom-8">
        <AnimatePresence>
          {foundNotice !== null && FOUND_MESSAGES[foundNotice] && (
            <motion.div
              key={foundNotice}
              role="status"
              data-found-notice={foundNotice}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.35, ease: "easeOut" } }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, transition: { duration: 0.6, ease: "easeIn" } }}
              onClick={() => {
                dismissFoundNotice();
                setStatusOpen(true);
              }}
              className="pointer-events-auto flex max-w-md cursor-pointer break-keep flex-col items-center gap-1.5 border border-star/25 bg-bg-soft/90 px-5 py-3 text-center shadow-[0_0_24px_rgba(255,214,120,0.15)] backdrop-blur-sm"
            >
              <span className="text-[11px] tracking-[0.2em] text-star">
                기억 조각 {foundNotice} / {total}
              </span>
              <span className="font-serif-kr text-sm leading-relaxed text-text">{FOUND_MESSAGES[foundNotice]}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
