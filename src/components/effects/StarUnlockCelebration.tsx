"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useStarCollection } from "@/context/StarCollectionContext";
import { useSiteMode } from "@/context/SiteModeContext";
import { GoldStar, GoldStarPiece, STAR_PIECE_CENTERS } from "./starShapes";

/**
 * 별 완성 연출 타이밍(초).
 * 일곱 조각이 화면 중앙을 둘러싼 원 위에 나타나(APPEAR) -> 원을 따라 돌며 원이 점점 작아지고(ORBIT)
 * -> 중앙에서 하나로 맞춰져 첫 방문 때의 큰 별이 된다(ASSEMBLED_AT) -> 첫 문구
 * -> 잠깐의 여운 뒤 화면이 짧게 흔들리며 별 뒤로 금빛이 퍼지고 두 번째 문구(BLOOM_AT)
 * -> 화면이 안정되면 마지막 안내와 '닫기'.
 */
const APPEAR = 0.5;
const ORBIT_AT = 0.35;
const ORBIT = 2.9;
const ASSEMBLED_AT = ORBIT_AT + ORBIT;
const LINE1_AT = ASSEMBLED_AT + 0.35;
const BLOOM_AT = LINE1_AT + 1.5;
const SCREEN_SHAKE = 0.5;
const LINE3_AT = BLOOM_AT + SCREEN_SHAKE + 0.9;
const CLOSE_AT = LINE3_AT + 0.5;

const LINES = ["7개의 조각이 전부 모였습니다.", "새로운 길이 열렸습니다.", "새로운 길을 찾아보세요."];
const LINE_AT = [LINE1_AT, BLOOM_AT, LINE3_AT];

/** 원 위 시작 각도 - 조각 i가 별 안의 제자리 방향 근처에서 출발하도록 무게중심 방향을 쓴다. */
const START_ANGLES = STAR_PIECE_CENTERS.map(([x, y], i) =>
  Math.hypot(x - 50, y - 50) < 4 ? (Math.PI * 2 * i) / 7 : Math.atan2(y - 50, x - 50)
);

/**
 * 별 7개를 다 모은 순간(6 -> 7) 딱 한 번 뜨는 완성 연출. justUnlocked는 수집 개수가 7이 되는
 * 그 순간에만 true가 되므로 새로고침이나 페이지 이동으로는 다시 뜨지 않는다. 숨겨진 페이지로 가는
 * 길은 알려주지 않는다(기존처럼 직접 찾아야 한다).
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

type Layout = { vw: number; vh: number; size: number; cx: number; cy: number; r0: number };

/** 별은 첫 방문의 큰 별처럼 가로폭 절반까지, 아래 문구 자리를 남기도록 세로 40% 이내로 둔다. */
function measure(): Layout {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const size = Math.round(Math.min(vw * 0.5, vh * 0.4));
  return { vw, vh, size, cx: vw / 2, cy: Math.round(vh * 0.4), r0: Math.min(vw, vh) * 0.4 };
}

/** 조각 i의 궤도 키프레임 - 무게중심이 원 위를 돌며 원이 줄어, 끝에는 별 속 제자리(이동 0)에 온다. */
function orbitFrames(i: number, l: Layout) {
  const n = 48;
  const [px, py] = STAR_PIECE_CENTERS[i];
  const offX = ((px - 50) / 100) * l.size;
  const offY = ((py - 50) / 100) * l.size;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    // 반지름은 처음엔 천천히, 뒤로 갈수록 빨리 줄고 / 회전은 원이 작아질수록 빨라진다.
    const shrink = t * t * (3 - 2 * t);
    const r = l.r0 * (1 - shrink);
    const theta = START_ANGLES[i] - Math.PI * 2 * 1.25 * (1 - Math.pow(1 - t, 1.6)) - Math.PI * 2 * 1.25;
    const k01 = r / l.r0;
    xs.push(k === n ? 0 : r * Math.cos(theta) - offX * k01);
    ys.push(k === n ? 0 : r * Math.sin(theta) - offY * k01);
  }
  return { xs, ys };
}

function Completion({ onClose }: { onClose: () => void }) {
  const reduced = useReducedMotion() === true;
  // justUnlocked는 클릭으로만 켜지므로 이 컴포넌트는 항상 브라우저에서 처음 그려진다.
  const [l] = useState(measure);
  const [assembled, setAssembled] = useState(reduced);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (reduced) return;
    const id = window.setTimeout(() => setAssembled(true), ASSEMBLED_AT * 1000);
    return () => window.clearTimeout(id);
  }, [reduced]);

  const box = { left: l.cx - l.size / 2, top: l.cy - l.size / 2, width: l.size, height: l.size };
  const bloom = Math.hypot(l.vw, l.vh) * 1.1;
  const shakeAmp = Math.max(4, Math.min(10, l.vw * 0.008));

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
      className="fixed inset-0 z-[80] overflow-hidden bg-black/85 backdrop-blur-sm"
    >
      {/* 화면 전체 - 금빛이 퍼지는 순간 짧게 한 번 흔들린다. */}
      <motion.div
        className="absolute inset-0"
        initial={false}
        animate={reduced ? { x: 0, y: 0 } : { x: [0, -shakeAmp, shakeAmp, -shakeAmp * 0.6, shakeAmp * 0.35, 0], y: [0, shakeAmp * 0.4, -shakeAmp * 0.5, shakeAmp * 0.3, 0, 0] }}
        transition={reduced ? { duration: 0 } : { delay: BLOOM_AT, duration: SCREEN_SHAKE, ease: "easeOut" }}
      >
        {/* 별 뒤로 퍼지는 금빛 - 화면 끝까지 번졌다가 별 둘레의 은은한 빛으로 남는다. */}
        <motion.div
          data-complete-bloom
          aria-hidden
          className="pointer-events-none absolute rounded-full"
          style={{
            left: l.cx - bloom / 2,
            top: l.cy - bloom / 2,
            width: bloom,
            height: bloom,
            mixBlendMode: "screen",
            background:
              "radial-gradient(circle, rgba(255,240,190,0.9) 0%, rgba(255,214,120,0.5) 14%, rgba(255,190,90,0.18) 34%, transparent 62%)",
          }}
          initial={reduced ? false : { opacity: 0, scale: 0.05 }}
          animate={reduced ? { opacity: 0.45, scale: 0.55 } : { opacity: [0, 1, 0.45], scale: [0.05, 1, 0.55] }}
          transition={reduced ? { duration: 0 } : { delay: BLOOM_AT, duration: 1.6, times: [0, 0.3, 1], ease: "easeOut" }}
        />

        {/* 일곱 조각 - 원을 따라 돌며 원이 작아지고, 중앙에서 하나로 맞춰진다. */}
        {!reduced &&
          !assembled &&
          STAR_PIECE_CENTERS.map(([px, py], i) => {
            const f = orbitFrames(i, l);
            const spin = (i % 2 === 0 ? 1 : -1) * 220;
            return (
              <motion.div
                key={i}
                data-complete-piece={i}
                aria-hidden
                className="absolute"
                style={{
                  ...box,
                  transformOrigin: `${px}% ${py}%`,
                  filter: "drop-shadow(0 0 12px rgba(255,226,150,0.8))",
                }}
                initial={{ x: f.xs[0], y: f.ys[0], scale: 0.2, rotate: spin, opacity: 0 }}
                animate={{ x: f.xs, y: f.ys, scale: [0.2, 0.55, 1], rotate: [spin, spin * 0.6, 0], opacity: 1 }}
                transition={{
                  x: { delay: ORBIT_AT, duration: ORBIT, ease: "linear" },
                  y: { delay: ORBIT_AT, duration: ORBIT, ease: "linear" },
                  scale: { delay: 0.05 * i, duration: ORBIT_AT + ORBIT - 0.05 * i, times: [0, APPEAR / ORBIT, 1], ease: "easeInOut" },
                  rotate: { delay: 0.05 * i, duration: ORBIT_AT + ORBIT - 0.05 * i, times: [0, APPEAR / ORBIT, 1], ease: "easeInOut" },
                  opacity: { delay: 0.05 * i, duration: APPEAR },
                }}
              >
                <GoldStarPiece index={i} className="h-full w-full" />
              </motion.div>
            );
          })}

        {/* 완성된 별 - 첫 방문 때 깨지기 전의 큰 금빛 별과 같은 도형. */}
        {assembled && (
          <motion.div
            data-complete-star
            aria-hidden
            className="absolute"
            style={{ ...box, filter: "drop-shadow(0 0 24px rgba(255,226,150,0.85))" }}
            initial={reduced ? false : { scale: 1, filter: "drop-shadow(0 0 24px rgba(255,226,150,0.85)) brightness(1.8)" }}
            animate={
              reduced
                ? { scale: 1 }
                : { scale: [1, 1.06, 1], filter: "drop-shadow(0 0 24px rgba(255,226,150,0.85)) brightness(1)" }
            }
            transition={reduced ? { duration: 0 } : { duration: 0.6, ease: "easeOut" }}
          >
            <GoldStar className="h-full w-full" />
          </motion.div>
        )}

        {/* 문구 - 세 줄의 자리를 미리 잡아 두어 하나씩 나타나도 위치가 흔들리지 않는다. */}
        <div
          className="absolute inset-x-0 flex flex-col items-center gap-3 px-6 text-center"
          style={{ top: l.cy + l.size / 2 + Math.max(24, l.vh * 0.04) }}
        >
          {LINES.map((line, i) => (
            <motion.p
              key={line}
              {...fadeIn(LINE_AT[i])}
              className={`font-serif-kr ${i === 2 ? "mt-2 text-sm text-text-soft sm:text-base" : "text-base text-text sm:text-xl"}`}
            >
              {line}
            </motion.p>
          ))}
          <motion.button
            type="button"
            onClick={onClose}
            {...fadeIn(CLOSE_AT)}
            className="mt-4 border border-text-soft/40 px-7 py-2.5 text-xs tracking-[0.2em] text-text-soft transition-colors hover:border-star hover:text-star"
          >
            닫기
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}
