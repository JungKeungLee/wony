"use client";

import { useId, type RefObject } from "react";
import { motion } from "framer-motion";

export type EnvelopePhase = "sealed" | "opening" | "open";

/**
 * 큰 봉투의 개봉 타이밍(초). 봉투가 짧게 움찔한 뒤(SHAKE) 덮개가 힘 있게 젖혀진다(FLAP).
 * 그 뒤의 금빛 폭발과 편지 비행은 LetterBurstLayer가 맡는다.
 */
export const ENVELOPE_TIMING = {
  shakeDuration: 0.28,
  flapDelay: 0.24,
  flapDuration: 0.26,
} as const;

interface LetterEnvelopeProps {
  phase: EnvelopePhase;
  reducedMotion: boolean;
  /** 편지가 튀어나오는 봉투 입구 - 개봉 연출 레이어가 출발 위치로 측정한다. */
  mouthRef: RefObject<HTMLDivElement | null>;
  onOpen: () => void;
}

export default function LetterEnvelope({ phase, reducedMotion, mouthRef, onOpen }: LetterEnvelopeProps) {
  const isSealed = phase === "sealed";
  const animateOpening = phase === "opening" && !reducedMotion;
  const t = ENVELOPE_TIMING;

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative aspect-[16/10] w-[min(74vw,300px)] sm:w-[420px] lg:w-[500px]" style={{ perspective: 900 }}>
        {/* 조명 - 위에서 봉투로 떨어지는 촛불빛 같은 따뜻한 빛과 바닥에 지는 타원 그림자. 둘 다 정지 그라데이션이다. */}
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-x-[45%] -top-[95%] bottom-[-35%] -z-10 bg-[radial-gradient(ellipse_50%_55%_at_50%_58%,rgba(255,214,160,0.19)_0%,rgba(255,214,160,0.08)_45%,transparent_75%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-[-6%] -bottom-[16%] -z-10 h-[22%] bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.6)_0%,rgba(0,0,0,0.28)_45%,transparent_72%)]"
        />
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
          <div className="absolute inset-0 rounded-[3px] bg-[#cdb480] shadow-[0_26px_60px_rgba(0,0,0,0.55),0_0_36px_rgba(255,224,170,0.08)]" />
          <div className="absolute inset-x-[4%] top-[4%] h-[58%] rounded-sm bg-gradient-to-b from-[#5e4528]/60 to-[#a88a55]/20" />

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
            className="absolute inset-0 z-[2] rounded-[3px] bg-[linear-gradient(176deg,#efe3c6_0%,#e6d6b2_70%,#dccaa2_100%)]"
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

          <div
            aria-hidden
            className="paper-grain pointer-events-none absolute inset-0 z-[2] rounded-[3px] shadow-[inset_0_0_28px_rgba(110,80,35,0.20),inset_0_-3px_8px_rgba(110,80,35,0.22),inset_1px_0_0_rgba(255,248,230,0.45),inset_-1px_0_0_rgba(255,248,230,0.3)]"
            style={{ clipPath: "polygon(0 0, 50% 54%, 100% 0, 100% 100%, 0 100%)" }}
          />
          {/* 봉인된 동안 덮개 끝 아래에 지는 얇은 그림자 - 덮개가 종이 한 장 두께로 떠 보이게 한다. */}
          {isSealed && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 z-[3] h-[58%] bg-[#8a6c3c]/30"
              style={{ clipPath: "polygon(0 0, 100% 0, 50% 100%)" }}
            />
          )}

          {/* 덮개 - 윗변을 축으로 위로 젖혀진다(살짝 넘어갔다 돌아오는 ease로 힘 있게). */}
          <motion.div
            aria-hidden
            initial={animateOpening ? { rotateX: 0 } : false}
            animate={{ rotateX: isSealed ? 0 : 180 }}
            transition={
              reducedMotion || phase === "open"
                ? { duration: 0 }
                : { delay: t.flapDelay, duration: t.flapDuration, ease: [0.2, 1.45, 0.4, 1] }
            }
            style={{ transformOrigin: "top center", clipPath: "polygon(0 0, 100% 0, 50% 100%)" }}
            className="absolute inset-x-0 top-0 z-[3] h-[56%] bg-[linear-gradient(180deg,#e9dbb8_0%,#dcc79c_70%,#d2bb8c_100%)]"
          >
            <div aria-hidden className="paper-grain absolute inset-0" />
            <div aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,250,232,0.38)_0%,rgba(255,250,232,0.08)_38%,transparent_60%)]" />
          </motion.div>

          {/* 밀랍 봉인 - 클릭/탭하면 개봉이 시작되고, 개봉 순간 부서지듯 사라진다. */}
          {isSealed && (
            <motion.button
              type="button"
              onClick={onOpen}
              aria-label="밀랍 봉인을 뜯어 편지 열기"
              whileHover={reducedMotion ? undefined : { scale: 1.08 }}
              whileTap={reducedMotion ? undefined : { scale: 0.94 }}
              className={`${SEAL_CLASS} cursor-pointer outline-none ring-pink/70 focus-visible:ring-2`}
            >
              <span aria-hidden className="pointer-events-none absolute -inset-[45%] -z-10 rounded-full bg-[radial-gradient(circle,rgba(255,190,170,0.28)_0%,rgba(255,200,160,0.10)_40%,transparent_68%)]" />
              <SealFace />
              {!reducedMotion && (
                <motion.span
                  aria-hidden
                  animate={{ opacity: [0.4, 0, 0.4], scale: [1, 1.28, 1] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                  className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#f0b0a8]/55"
                />
              )}
            </motion.button>
          )}
          {animateOpening && (
            <motion.div
              aria-hidden
              initial={{ scale: 1, rotate: 0, opacity: 1 }}
              animate={{ scale: [1, 1.28, 0], rotate: 28, opacity: [1, 1, 0] }}
              transition={{ duration: 0.32, ease: "easeIn" }}
              className={`${SEAL_CLASS} pointer-events-none`}
            >
              <SealFace />
            </motion.div>
          )}
        </motion.div>
      </div>

      <p
        aria-live="polite"
        className={`font-serif-kr text-sm tracking-wide text-text/80 transition-opacity duration-300 sm:text-base lg:text-lg ${
          isSealed ? "opacity-100" : "opacity-0"
        }`}
      >
        봉인을 눌러 편지를 열어보세요
      </p>
    </div>
  );
}

const SEAL_CLASS =
  "absolute left-1/2 top-[56%] z-10 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full sm:h-20 sm:w-20 lg:h-24 lg:w-24";

/** 밀랍 가장자리 - 완전한 원 대신 녹아 퍼진 듯 살짝 울퉁불퉁한 윤곽(고정값이라 렌더마다 같다). */
const SEAL_EDGE = (() => {
  const pts: string[] = [];
  const n = 72;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 45 + 1.8 * Math.sin(a * 5 + 0.7) + 1.1 * Math.sin(a * 9 + 2.1) + 2.4 * Math.max(0, Math.sin(a * 3 - 0.4)) ** 6;
    pts.push(`${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join(" L")} Z`;
})();

/** 밀랍 봉인 그림 - 울퉁불퉁한 가장자리, 눌린 안쪽 원, 양각 W, 위쪽 하이라이트. 정지 SVG 한 장이다. */
function SealFace() {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 100 100" aria-hidden className="absolute -inset-[6%] h-[112%] w-[112%] overflow-visible">
      <defs>
        <radialGradient id={`wax-${id}`} cx="36%" cy="30%" r="75%">
          <stop offset="0" stopColor="#d4626f" />
          <stop offset="0.5" stopColor="#9e2b3d" />
          <stop offset="1" stopColor="#5e1222" />
        </radialGradient>
        <radialGradient id={`press-${id}`} cx="60%" cy="66%" r="70%">
          <stop offset="0" stopColor="#b33d4f" />
          <stop offset="1" stopColor="#7a1d2f" />
        </radialGradient>
      </defs>
      <path d={SEAL_EDGE} transform="translate(1.5 3.5)" fill="#2a0508" opacity="0.45" />
      <path d={SEAL_EDGE} fill={`url(#wax-${id})`} />
      <circle cx="50" cy="50" r="31" fill={`url(#press-${id})`} />
      <circle cx="50" cy="50" r="31" fill="none" stroke="#3d0812" strokeOpacity="0.45" strokeWidth="1.6" />
      <circle cx="50" cy="50.8" r="31.6" fill="none" stroke="#f6c9b8" strokeOpacity="0.32" strokeWidth="0.9" />
      <text x="50" y="61" textAnchor="middle" className="font-display" fontSize="31" fill="#3d0812" fillOpacity="0.5" transform="translate(0.9 1.1)">
        W
      </text>
      <text x="50" y="61" textAnchor="middle" className="font-display" fontSize="31" fill="#f3cfbd">
        W
      </text>
      <ellipse cx="34" cy="27" rx="15" ry="7" transform="rotate(-32 34 27)" fill="#fff" opacity="0.16" />
    </svg>
  );
}
