"use client";

/**
 * [기존 운영 연출] 미리보기 쿠키가 없는 방문자에게 보여주는 편지 봉투 연출(커밋 0c854ec 그대로).
 * 새 4.5초 연출은 LetterGrid.tsx(미리보기 전용) - 정식 공개 때 이 파일들(*Legacy)을 정리하면 된다.
 */

import type { RefObject } from "react";
import { AnimatePresence, motion } from "framer-motion";

export type EnvelopePhase = "sealed" | "opening" | "open";

/**
 * 편지 열람 화면의 큰 봉투 연출 타이밍(초). 봉투가 짧게 움찔한 뒤(SHAKE) 덮개가 힘 있게
 * 젖혀지고(FLAP), 그 순간부터 LetterBurstSlot이 편지를 STAGGER 간격으로 튀어 올린다.
 */
export const ENVELOPE_TIMING = {
  shakeDuration: 0.28,
  flapDelay: 0.24,
  flapDuration: 0.26,
  launchStart: 0.42,
  stagger: 0.12,
  flight: 1.6,
} as const;

/** 개봉 시작부터 편지 6장이 모두 자리 잡을 때까지(초) - 이후 편지를 고를 수 있다. */
export const ENVELOPE_REVEAL_TOTAL =
  ENVELOPE_TIMING.launchStart + ENVELOPE_TIMING.stagger * 5 + ENVELOPE_TIMING.flight;

interface LetterEnvelopeProps {
  phase: EnvelopePhase;
  reducedMotion: boolean;
  /** 편지가 튀어나오는 봉투 입구 - LetterBurstSlot이 출발 위치로 측정한다. */
  mouthRef: RefObject<HTMLDivElement | null>;
  onOpen: () => void;
}

export default function LetterEnvelope({ phase, reducedMotion, mouthRef, onOpen }: LetterEnvelopeProps) {
  const isSealed = phase === "sealed";
  const animateOpening = phase === "opening" && !reducedMotion;
  const t = ENVELOPE_TIMING;

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative aspect-[16/10] w-[min(74vw,300px)] sm:w-[380px]" style={{ perspective: 900 }}>
        <motion.div
          className="absolute inset-0"
          animate={
            animateOpening
              ? { rotate: [0, -3.5, 3.5, -2.5, 1.5, 0], scale: [1, 1.05, 1.05, 1.03, 1.01, 1] }
              : undefined
          }
          transition={{ duration: t.shakeDuration, ease: "easeInOut" }}
        >
          {/* 봉투 뒷면과 안쪽 그림자 - 덮개가 열리면 V자 입구로 보인다. */}
          <div className="absolute inset-0 rounded-md bg-[#d9c28f] shadow-[0_30px_80px_rgba(0,0,0,0.6),0_0_40px_rgba(255,230,167,0.12)]" />
          <div className="absolute inset-x-[4%] top-[4%] h-[58%] rounded-sm bg-gradient-to-b from-[#6e5330]/55 to-[#a88a55]/20" />

          <div ref={mouthRef} aria-hidden className="absolute left-1/2 top-[10%] h-px w-1/2 -translate-x-1/2" />

          {/* 덮개가 열리는 순간 입구에서 터지는 빛 - 방송 화면에서도 개봉 순간이 잘 보이게 한다. */}
          {animateOpening && (
            <motion.span
              aria-hidden
              initial={{ opacity: 0, scale: 0.3 }}
              animate={{ opacity: [0, 1, 0], scale: [0.3, 1.7, 2.3] }}
              transition={{ delay: t.flapDelay + 0.08, duration: 0.75, ease: "easeOut" }}
              className="pointer-events-none absolute left-1/2 top-0 z-[4] h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(255,236,190,0.95),rgba(255,214,150,0.35)_40%,transparent_68%)]"
            />
          )}

          {/* 앞주머니 - 위쪽이 V자로 파인 봉투 앞면. */}
          <div
            className="absolute inset-0 z-[2] rounded-md bg-gradient-to-b from-[#f3e6c8] to-[#e9d8b2]"
            style={{ clipPath: "polygon(0 0, 50% 54%, 100% 0, 100% 100%, 0 100%)" }}
          />
          <div
            aria-hidden
            className="absolute inset-0 z-[2] rounded-md opacity-60"
            style={{
              background:
                "linear-gradient(to top right, transparent 49.6%, rgba(160,130,80,0.35) 50%, transparent 50.4%), linear-gradient(to top left, transparent 49.6%, rgba(160,130,80,0.35) 50%, transparent 50.4%)",
              clipPath: "polygon(0 100%, 50% 54%, 100% 100%)",
            }}
          />

          {/* 덮개 - 윗변을 축으로 위로 젖혀진다(살짝 넘어갔다 돌아오는 ease로 힘 있게). */}
          <motion.div
            aria-hidden
            initial={false}
            animate={{ rotateX: isSealed ? 0 : 180 }}
            transition={
              reducedMotion || phase === "open"
                ? { duration: 0 }
                : { delay: t.flapDelay, duration: t.flapDuration, ease: [0.2, 1.45, 0.4, 1] }
            }
            style={{ transformOrigin: "top center", clipPath: "polygon(0 0, 100% 0, 50% 100%)" }}
            className="absolute inset-x-0 top-0 z-[3] h-[56%] bg-gradient-to-b from-[#ecdcb3] to-[#d2b880]"
          />

          {/* 밀랍 봉인 - 클릭/탭하면 개봉이 시작된다. 개봉과 동시에 부서지듯 사라진다. */}
          <AnimatePresence>
            {isSealed && (
              <motion.button
                key="seal"
                type="button"
                onClick={onOpen}
                aria-label="밀랍 봉인을 뜯어 편지 열기"
                initial={false}
                exit={
                  reducedMotion
                    ? { opacity: 0, transition: { duration: 0 } }
                    : { scale: [1, 1.25, 0], rotate: 25, opacity: [1, 1, 0], transition: { duration: 0.3, ease: "easeIn" } }
                }
                whileHover={reducedMotion ? undefined : { scale: 1.08 }}
                whileTap={reducedMotion ? undefined : { scale: 0.94 }}
                className="absolute left-1/2 top-[56%] z-10 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#d65a69,#a12a3c_55%,#6c1424)] shadow-[0_6px_16px_rgba(60,0,10,0.55),inset_0_-3px_6px_rgba(0,0,0,0.35)] outline-none ring-pink/70 focus-visible:ring-2 sm:h-20 sm:w-20"
              >
                <span className="absolute inset-[7px] rounded-full border border-[#f3c3a0]/45" />
                <span className="font-display text-xl text-[#f8dcc0] drop-shadow-[0_1px_0_rgba(0,0,0,0.4)] sm:text-2xl">W</span>
                {!reducedMotion && (
                  <motion.span
                    aria-hidden
                    animate={{ opacity: [0.55, 0, 0.55], scale: [1, 1.35, 1] }}
                    transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                    className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#f0a3ae]/60"
                  />
                )}
              </motion.button>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      <p
        aria-live="polite"
        className={`font-serif-kr text-sm text-text-soft transition-opacity duration-300 sm:text-base ${
          isSealed ? "opacity-100" : "opacity-0"
        }`}
      >
        봉인을 눌러 편지를 열어보세요
      </p>
    </div>
  );
}
