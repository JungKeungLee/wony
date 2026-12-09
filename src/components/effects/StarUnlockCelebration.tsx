"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useStarCollection } from "@/context/StarCollectionContext";
import { useSiteMode } from "@/context/SiteModeContext";
import { GoldStar, StarShard } from "./starShapes";

/**
 * 별 완성 연출 타이밍(초). 일곱 조각이 화면 위쪽 한 점으로 모이고(GATHER) -> 금빛이 퍼지며
 * 완성된 큰 별이 나타나(FORM_AT) -> 화면 중앙으로 천천히 내려와 멈춘다(DESCEND) -> 문구가 차례로.
 */
const GATHER = 0.95;
const FORM_AT = 0.9;
const DESCEND_AT = 1.25;
const DESCEND = 1.8;
const LINE1_AT = DESCEND_AT + DESCEND + 0.1;
const LINE2_AT = LINE1_AT + 0.9;
const CLOSE_AT = LINE2_AT + 0.7;

const LINES = ["일곱 개의 기억 조각이 모였습니다.", "숨겨진 페이지를 찾아 떠나세요."];

/** 조각들이 모여들기 시작하는 방향(화면 둘레에 고르게). */
const SHARD_ANGLES = Array.from({ length: 7 }, (_, i) => (Math.PI * 2 * i) / 7 - Math.PI / 2 + 0.3);

/**
 * 별 7개를 다 모은 순간(6 -> 7) 딱 한 번 뜨는 완성 연출. justUnlocked는 수집 개수가 7이 되는
 * 그 순간에만 true가 되므로 새로고침이나 페이지 이동으로는 다시 뜨지 않는다. 숨겨진 페이지로 가는
 * 길은 알려주지 않는다(기존처럼 Footer의 입구를 직접 찾아야 한다).
 */
export default function StarUnlockCelebration() {
  const { isContributeMode } = useSiteMode();
  const { justUnlocked, dismissJustUnlocked } = useStarCollection();

  return (
    <AnimatePresence>
      {!isContributeMode && justUnlocked && <Completion key="star-complete" onClose={dismissJustUnlocked} />}
    </AnimatePresence>
  );
}

function Completion({ onClose }: { onClose: () => void }) {
  const reduced = useReducedMotion() === true;
  // justUnlocked는 클릭으로만 켜지므로 이 컴포넌트는 항상 브라우저에서 처음 그려진다.
  const [size] = useState(() => (window.innerWidth < 640 ? 112 : 150));
  /** 별이 처음 완성되는 화면 위쪽 지점에서 중앙까지 내려오는 거리(px). */
  const [descent] = useState(() => Math.round(window.innerHeight * 0.3));
  const [reach] = useState(() => Math.hypot(window.innerWidth, window.innerHeight) * 0.6);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const fadeIn = (delay: number) =>
    reduced
      ? { initial: false as const, animate: { opacity: 1, y: 0 } }
      : {
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: { delay, duration: 0.7, ease: "easeOut" as const },
        };

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="별 완성"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.35 }}
      className="fixed inset-0 z-[80] overflow-hidden bg-black/80 backdrop-blur-sm"
    >
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 px-6 text-center">
        <div className="relative" style={{ width: size, height: size }}>
          {!reduced && (
            <>
              {/* 일곱 조각이 사방에서 별이 생길 자리(중앙보다 descent만큼 위)로 모여든다. */}
              {SHARD_ANGLES.map((a, i) => (
                <motion.div
                  key={i}
                  className="absolute left-1/2 top-1/2 -ml-3 -mt-3 h-6 w-6 text-star"
                  initial={{ x: Math.cos(a) * reach, y: Math.sin(a) * reach - descent, opacity: 0, rotate: 0 }}
                  animate={{
                    x: [Math.cos(a) * reach, 0],
                    y: [Math.sin(a) * reach - descent, -descent],
                    opacity: [0, 1, 1, 0],
                    rotate: [0, 270],
                  }}
                  transition={{
                    duration: GATHER,
                    delay: i * 0.03,
                    ease: [0.3, 0, 0.2, 1],
                    opacity: { duration: GATHER + 0.05, delay: i * 0.03, times: [0, 0.15, 0.9, 1] },
                  }}
                >
                  <StarShard className="h-full w-full drop-shadow-[0_0_8px_rgba(255,226,150,1)]" />
                </motion.div>
              ))}

              {/* 조각이 하나로 모이는 순간 퍼지는 금빛 - 화면 가장자리까지 번졌다가 걷힌다. */}
              <motion.div
                className="pointer-events-none absolute left-1/2 top-1/2 rounded-full"
                style={{
                  width: reach * 2.2,
                  height: reach * 2.2,
                  marginLeft: -reach * 1.1,
                  marginTop: -reach * 1.1 - descent,
                  mixBlendMode: "screen",
                  background:
                    "radial-gradient(circle, rgba(255,246,210,0.95) 0%, rgba(255,220,140,0.6) 18%, rgba(255,200,100,0.25) 42%, transparent 70%)",
                }}
                initial={{ opacity: 0, scale: 0.05 }}
                animate={{ opacity: [0, 1, 0], scale: [0.05, 1, 1.05] }}
                transition={{ delay: FORM_AT, duration: 1.5, times: [0, 0.3, 1], ease: "easeOut" }}
              />
            </>
          )}

          {/* 완성된 큰 별 - 위에서 나타나 중앙으로 천천히 내려와 멈춘다. */}
          <motion.div
            className="absolute inset-0"
            initial={reduced ? false : { opacity: 0, scale: 0.5, y: -descent }}
            animate={
              reduced
                ? { opacity: 1, scale: 1, y: 0 }
                : { opacity: [0, 1, 1], scale: [0.5, 1.12, 1], y: [-descent, -descent, 0] }
            }
            transition={
              reduced
                ? { duration: 0 }
                : {
                    delay: FORM_AT,
                    duration: DESCEND_AT - FORM_AT + DESCEND,
                    times: [0, (DESCEND_AT - FORM_AT) / (DESCEND_AT - FORM_AT + DESCEND), 1],
                    ease: ["easeOut", [0.33, 0, 0.2, 1]],
                  }
            }
            style={{ filter: "drop-shadow(0 0 22px rgba(255,226,150,0.75))" }}
          >
            <GoldStar className="h-full w-full" />
          </motion.div>
        </div>

        <div className="flex flex-col items-center gap-2">
          {LINES.map((line, i) => (
            <motion.p
              key={line}
              {...fadeIn(i === 0 ? LINE1_AT : LINE2_AT)}
              className="font-serif-kr text-base text-text sm:text-xl"
            >
              {line}
            </motion.p>
          ))}
        </div>

        <motion.button
          type="button"
          onClick={onClose}
          {...fadeIn(CLOSE_AT)}
          className="mt-2 border border-text-soft/40 px-7 py-2.5 text-xs tracking-[0.2em] text-text-soft transition-colors hover:border-star hover:text-star"
        >
          닫기
        </motion.button>
      </div>
    </motion.div>
  );
}
