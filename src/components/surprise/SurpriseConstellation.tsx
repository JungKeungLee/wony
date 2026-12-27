"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { TIMELINE_DATA } from "@/data/timeline";
import RevealChars from "./RevealChars";

/**
 * 히든 페이지 오프닝 직후의 "열두 달의 별자리" (기존 TIMELINE 사진 몽타주를 대체 - 사진은 쓰지 않는다).
 * 1월부터 12월까지 밤하늘에 별이 하나씩 떠오르고, 그 달의 기존 감성 문구(TIMELINE 데이터의 quote)가 함께 나온다.
 * 계절에 따라 배경 조명과 별빛 색이 바뀌고, 마지막에 12개 별을 금빛 선으로 이어 하나의 별자리를 완성한 뒤
 * 마무리 문구를 보여준다. 전체 약 28초(기존 몽타주 진행 시간), 끝나면 onComplete로 자동 스크롤 단계에 넘긴다.
 * 움직임은 CSS(opacity·transform·stroke-dashoffset)만 쓴다 - globals.css의 mc-* 참고.
 */

const INTRO_MS = 1200;
const MONTH_MS = 1750;
const CONNECT_MS = 2400;
const CLOSING_MS = 3400;
// 모션 줄이기: 같은 순서를 짧게(문구는 읽을 수 있게 조금 남긴다).
const REDUCED = { intro: 300, month: 900, connect: 600, closing: 2600 };

type Season = "winter" | "spring" | "summer" | "autumn";

function seasonOf(month: number): Season {
  if (month === 12 || month <= 2) return "winter";
  if (month <= 5) return "spring";
  if (month <= 8) return "summer";
  return "autumn";
}

/** 계절별 별빛 색 - 겨울은 푸른 흰빛, 봄은 분홍빛, 여름은 청록빛, 가을은 호박빛. 완성된 별자리는 금빛. */
const STAR_COLOR: Record<Season, string> = {
  winter: "#d6e4ff",
  spring: "#ffd9e6",
  summer: "#c9fbef",
  autumn: "#ffd9a3",
};
const GOLD = "#f4cf8a";
const SEASONS: Season[] = ["winter", "spring", "summer", "autumn"];

/** 별자리 좌표(4:3 상자 기준 %) - 1월 왼쪽 아래에서 시작해 한 해를 따라 굽이치며 12월에서 맺는다. */
const POINTS: ReadonlyArray<{ x: number; y: number; size: number }> = [
  { x: 8, y: 66, size: 6 },
  { x: 17, y: 47, size: 7 },
  { x: 27, y: 57, size: 5 },
  { x: 34, y: 35, size: 8 },
  { x: 44, y: 44, size: 6 },
  { x: 51, y: 22, size: 9 },
  { x: 60, y: 36, size: 6 },
  { x: 68, y: 19, size: 8 },
  { x: 76, y: 39, size: 6 },
  { x: 84, y: 27, size: 7 },
  { x: 91, y: 49, size: 6 },
  { x: 82, y: 70, size: 9 },
];

/** 배경의 희미한 별 - 매번 같은 배치(고정 시드)라 렌더마다 바뀌지 않는다. */
const DUST = Array.from({ length: 46 }, (_, i) => {
  const r = (n: number) => {
    const v = Math.sin((i + 1) * 9301 + n * 49297) * 233280;
    return v - Math.floor(v);
  };
  return { x: r(1) * 100, y: r(2) * 100, size: 0.8 + r(3) * 1.6, delay: r(4) * 6, dur: 3 + r(5) * 4 };
});

const MONTH_ABBR = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

interface SurpriseConstellationProps {
  onComplete: () => void;
}

export default function SurpriseConstellation({ onComplete }: SurpriseConstellationProps) {
  const reduced = useReducedMotion() ?? false;
  const t = reduced
    ? REDUCED
    : { intro: INTRO_MS, month: MONTH_MS, connect: CONNECT_MS, closing: CLOSING_MS };
  /** -1: 빈 밤하늘, 0~11: 그 달까지 별이 뜸, 12: 금빛 선 연결, 13: 마무리 문구, 14: 끝 */
  const [step, setStep] = useState(-1);

  useEffect(() => {
    if (step >= 14) return;
    const wait = step === -1 ? t.intro : step <= 11 ? t.month : step === 12 ? t.connect : t.closing;
    const id = window.setTimeout(() => setStep((s) => s + 1), wait);
    return () => window.clearTimeout(id);
  }, [step, t.intro, t.month, t.connect, t.closing]);

  useEffect(() => {
    if (step === 14) onComplete();
    // onComplete는 부모가 매 렌더 새로 만들 수 있어 deps에서 뺀다 - 끝나는 순간 한 번만 부른다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  if (step >= 14) return null;

  const monthIndex = Math.min(Math.max(step, 0), 11);
  const season = seasonOf(monthIndex + 1);
  const connected = step >= 12;
  const current = step >= 0 && step <= 11 ? TIMELINE_DATA.find((m) => m.month === step + 1) : null;
  const linePoints = POINTS.map((p) => `${p.x},${p.y * 0.75}`).join(" ");

  return (
    <div className="fixed inset-0 z-[65] flex flex-col items-center justify-center gap-8 overflow-hidden bg-bg px-6 text-center">
      {/* 계절 조명 - 네 겹을 겹쳐 두고 지금 계절만 서서히 밝힌다(opacity 전환만). 완성 뒤에는 금빛 조명. */}
      {SEASONS.map((s) => (
        <div
          key={s}
          aria-hidden
          className={`mc-light mc-light-${s}`}
          style={{ opacity: !connected && step >= 0 && season === s ? 1 : 0 }}
        />
      ))}
      <div aria-hidden className="mc-light mc-light-gold" style={{ opacity: connected ? 1 : 0 }} />

      {/* 배경 별 먼지 */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {DUST.map((d, i) => (
          <span
            key={i}
            className="mc-dust"
            style={
              {
                left: `${d.x}%`,
                top: `${d.y}%`,
                width: d.size,
                height: d.size,
                animationDelay: `${d.delay}s`,
                animationDuration: `${d.dur}s`,
              } as CSSProperties
            }
          />
        ))}
      </div>

      {/* 별자리 */}
      <div className="relative aspect-[4/3] w-screen max-w-[820px] sm:w-full sm:max-w-[min(92vw,820px)]">
        <svg
          aria-hidden
          viewBox="0 0 100 75"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
        >
          <polyline
            points={linePoints}
            pathLength={1}
            fill="none"
            stroke={GOLD}
            strokeWidth={0.32}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`mc-line ${connected ? "is-drawn" : ""}`}
            style={{ transitionDuration: `${t.connect * 0.85}ms` }}
          />
        </svg>
        {POINTS.map((p, i) => {
          const lit = step >= i;
          const color = connected ? GOLD : STAR_COLOR[seasonOf(i + 1)];
          return (
            <div
              key={i}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${p.x}%`, top: `${p.y}%` }}
            >
              <span
                className={`mc-star ${lit ? "is-lit" : ""} ${step === i ? "is-current" : ""} ${connected ? "is-gold" : ""}`}
                style={{ width: p.size, height: p.size, "--mc-color": color } as CSSProperties}
              />
              <span
                className={`mc-label font-display ${lit ? "is-lit" : ""}`}
                style={{ color }}
              >
                {MONTH_ABBR[i]}
              </span>
            </div>
          );
        })}
      </div>

      {/* 그 달의 문구 / 마무리 문구 */}
      <div className="flex min-h-[5.5rem] flex-col items-center justify-start sm:min-h-[6rem]">
        <AnimatePresence mode="wait">
          {current && (
            <motion.div
              key={current.month}
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, filter: "blur(6px)", transition: { duration: reduced ? 0.1 : 0.35 } }}
              className="flex flex-col items-center gap-2"
            >
              <span
                className="font-display text-[10px] tracking-[0.5em] sm:text-xs"
                style={{ color: STAR_COLOR[season] }}
              >
                {current.monthLabel}
              </span>
              <p className="caption-legible break-keep font-serif-kr text-sm tracking-[0.08em] text-text-soft sm:text-base">
                <RevealChars text={current.quote} delayMs={reduced ? 0 : 150} stepMs={40} durationMs={600} />
              </p>
            </motion.div>
          )}
          {step === 13 && (
            <motion.div
              key="closing"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0.2 : 0.9, ease: "easeOut" }}
              className="caption-legible flex flex-col items-center gap-2 break-keep font-serif-kr text-lg text-text sm:text-2xl"
            >
              <RevealChars text="서로 다른 열두 달의 기억." delayMs={reduced ? 0 : 100} stepMs={50} durationMs={700} />
              <RevealChars text="함께였기에 모든 순간이 빛났습니다." delayMs={reduced ? 0 : 900} stepMs={50} durationMs={700} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
