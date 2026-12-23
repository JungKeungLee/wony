"use client";

import { useState, type CSSProperties } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { Letter } from "@/lib/types";

/** 카드가 살짝 떠오르는 클릭 피드백을 보여준 뒤 실제로 편지를 여는 시점까지의 지연. */
const LIFT_BEFORE_OPEN_MS = 140;
/** 클릭 시 잠깐 나타났다 사라지는 작은 별빛이 보이는 시간. */
const SPARK_VISIBLE_MS = 550;

/** 책상 위에 놓인 듯 아주 살짝씩 다른 기울기(도). 편지 id로 정해져 렌더마다 같다. */
const TILTS = [-1.1, 0.7, -0.4, 1, -0.8, 0.3, 0.9, -0.6];
/** 밀랍 색 3가지 - 같은 계열 안에서만 살짝씩 다르게(과한 색 대비 없이). */
const SEAL_TONES = [
  "radial-gradient(circle at 34% 30%, #cf6170, #9a2c3e 56%, #621426)",
  "radial-gradient(circle at 34% 30%, #b7536a, #7f2238 56%, #4f0e20)",
  "radial-gradient(circle at 34% 30%, #c66b5e, #8e3a30 56%, #5a1d18)",
];

function hashOf(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

interface LetterCardProps {
  letter: Letter;
  delay?: number;
  /** 이 편지가 지금 봉투로 열려있는 중인지 - true면 카드 쪽은 조용히 숨어서
   * shared layout(layoutId)이 봉투와 자리를 주고받는 동안 두 벌이 겹쳐 보이지
   * 않게 한다. */
  isActive: boolean;
  onOpen: () => void;
  /** false면 스크롤 등장 효과 없이 바로 보인다(봉투 개봉 연출이 위치/투명도를 직접 다룰 때). */
  animateIn?: boolean;
  /** false면 상세 화면과 공유하는 layoutId를 쓰지 않는다(개봉 연출용 복제 카드). */
  sharedLayout?: boolean;
}

/**
 * 편지 목록의 작은 봉투. 크림색 봉투 + 덮개 + 밀랍 봉인 위에 보낸 사람 이름을 적는다.
 * 기울기·그림자·봉인 반짝임은 모두 정지 상태이거나 hover 때만 짧게 transition되어,
 * 편지가 많아도 평소에는 매 프레임 비용이 없다.
 */
export default function LetterCard({ letter, delay = 0, isActive, onOpen, animateIn = true, sharedLayout = true }: LetterCardProps) {
  const from = letter.is_anonymous ? "익명의 팬" : letter.nickname;
  const [showSparks, setShowSparks] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const h = hashOf(letter.id);
  const tilt = TILTS[h % TILTS.length];
  const sealTone = SEAL_TONES[(h >> 3) % SEAL_TONES.length];

  function handleClick() {
    if (isActive) return;
    setShowSparks(true);
    window.setTimeout(() => setShowSparks(false), SPARK_VISIBLE_MS);
    // 카드가 살짝 뜨는 whileTap 반응을 잠깐 보여준 뒤 편지를 연다 - 바로 팝업이
    // 뜨는 대신 "편지를 살짝 들어 올리는" 순간을 느낄 수 있게 한 박자 늦춘다.
    window.setTimeout(onOpen, LIFT_BEFORE_OPEN_MS);
  }

  return (
    <motion.button
      type="button"
      onClick={handleClick}
      disabled={isActive}
      aria-hidden={isActive}
      layoutId={prefersReducedMotion || !sharedLayout ? undefined : `letter-envelope-${letter.id}`}
      initial={animateIn ? { opacity: 0, y: 24 } : false}
      whileInView={animateIn ? { opacity: 1, y: 0 } : undefined}
      viewport={{ once: true, margin: "-60px" }}
      whileHover={{ y: -4 }}
      whileTap={{ y: -5, scale: 1.02 }}
      transition={{ duration: 0.8, ease: "easeOut", delay }}
      style={{ opacity: isActive ? 0 : undefined, pointerEvents: isActive ? "none" : undefined }}
      className="group relative block w-full rounded-[3px] text-center outline-none transition-opacity duration-200 focus-visible:ring-2 focus-visible:ring-pink/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
    >
      {/* 기울기는 안쪽에만 준다 - 바깥 버튼은 상세 화면과 shared layout으로 자리를 주고받는다. */}
      <span
        style={{ "--tilt": `${tilt}deg` } as CSSProperties}
        className="letter-envelope-art relative block overflow-hidden rounded-[3px] px-3 pb-4 pt-[88px] shadow-[0_8px_16px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.4)] transition-[rotate,box-shadow] duration-500 ease-out [rotate:var(--tilt)] group-hover:shadow-[0_14px_26px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.4)] group-hover:[rotate:0deg] motion-reduce:[rotate:0deg] sm:px-5 sm:pb-5 sm:pt-[110px]"
      >
        {/* 덮개·접힘선은 .letter-envelope-art 배경 그림 한 장으로 그린다(globals.css). */}
        {/* 밀랍 봉인 - hover 때만 빛이 한 번 스친다(transition, 상시 애니메이션 없음). */}
        <span
          aria-hidden
          className="absolute left-1/2 top-[60px] flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center overflow-hidden rounded-full shadow-[0_3px_7px_rgba(60,10,15,0.45),inset_0_-2px_4px_rgba(0,0,0,0.3)] sm:top-[76px] sm:h-10 sm:w-10"
          style={{ background: sealTone }}
        >
          <span className="absolute inset-[4px] rounded-full border border-[#f3c8b0]/35" />
          <span className="font-display text-[11px] text-[#f6dcc6]/90 sm:text-[13px]">W</span>
          <span className="absolute inset-0 -translate-x-full opacity-0 bg-[linear-gradient(115deg,transparent_30%,rgba(255,240,225,0.45)_50%,transparent_70%)] transition-[translate,opacity] duration-700 ease-out group-hover:translate-x-full group-hover:opacity-100 motion-reduce:hidden" />
        </span>

        <span className="relative block font-serif-kr break-all text-[13px] leading-snug text-[#5a4530] sm:text-[15px]">
          From. {from}
        </span>
      </span>

      <AnimatePresence>
        {showSparks && (
          <>
            <motion.span
              key="spark-1"
              aria-hidden
              initial={{ opacity: 0, scale: 0.4, y: 0 }}
              animate={{ opacity: [0, 1, 0], scale: 1, y: -10 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.55, ease: "easeOut" }}
              className="pointer-events-none absolute left-6 top-3 text-xs text-star"
            >
              ✦
            </motion.span>
            <motion.span
              key="spark-2"
              aria-hidden
              initial={{ opacity: 0, scale: 0.4, y: 0 }}
              animate={{ opacity: [0, 1, 0], scale: 1, y: -8 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.55, delay: 0.08, ease: "easeOut" }}
              className="pointer-events-none absolute right-7 top-6 text-[10px] text-star/80"
            >
              ✦
            </motion.span>
          </>
        )}
      </AnimatePresence>
    </motion.button>
  );
}
