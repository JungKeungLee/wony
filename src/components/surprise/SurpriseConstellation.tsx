"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { TIMELINE_DATA } from "@/data/timeline";
import RevealChars from "./RevealChars";
import { useStarFieldCover } from "@/components/effects/StarField";

/**
 * 히든 페이지 오프닝 직후의 "열두 달의 별자리" (TIMELINE 사진 몽타주 대체 - 사진은 쓰지 않는다).
 * 1월부터 12월까지 별이 하나씩 떠오르며(그 달의 기존 감성 문구 = TIMELINE 데이터의 quote) 계절에 따라 조명과
 * 별빛 색이 바뀐다. 12개 별을 금빛 선으로 이으면 워니의 W 별자리가 되고, 선을 따라 금빛이 흐르며 뒤로 후광이
 * 번진 뒤 마무리 문구와 WONY가 나온다. 편지 수만큼의 별(SurpriseMessageStars)과는 별개의 구간이다.
 * 움직임은 CSS(opacity·transform·stroke-dashoffset)만 쓴다 - globals.css의 mc-* 참고.
 */

type Timing = { intro: number; month: number; connect: number; name: number; wony: number; thanks: number; fade: number };
const NORMAL: Timing = { intro: 1200, month: 1650, connect: 2600, name: 3400, wony: 3000, thanks: 3600, fade: 2400 };
// 모션 줄이기: 같은 순서를 짧게(문구는 읽을 수 있게 남긴다).
const REDUCED: Timing = { intro: 300, month: 900, connect: 500, name: 2600, wony: 1800, thanks: 2600, fade: 600 };

/** 단계: -1 빈 밤하늘, 0~11 그 달까지 별, 12 금빛 선 연결, 13 "열두 달의 기억이…", 14 WONY, 15 감사 문구, 16 여운 뒤 사라짐, 17 끝 */
const LAST = 17;

type Season = "winter" | "spring" | "summer" | "autumn";
function seasonOf(month: number): Season {
  if (month === 12 || month <= 2) return "winter";
  if (month <= 5) return "spring";
  if (month <= 8) return "summer";
  return "autumn";
}
/** 계절별 별빛 - 겨울 푸른 흰빛, 봄 분홍빛, 여름 청록빛, 가을 호박빛. 완성된 별자리는 금빛. */
const STAR_COLOR: Record<Season, string> = { winter: "#d6e4ff", spring: "#ffd9e6", summer: "#c9fbef", autumn: "#ffd9a3" };
const GOLD = "#f4cf8a";
const SEASONS: Season[] = ["winter", "spring", "summer", "autumn"];

/**
 * W 별자리(3:2 상자 기준 %). 1월 왼쪽 위에서 내려가 2월·3월, 4월 아래 꼭짓점, 6월 가운데 봉우리,
 * 9월 아래 꼭짓점을 지나 12월 오른쪽 위에서 맺는다. 실제 별자리처럼 간격·높이를 조금씩 흐트러뜨렸다.
 */
const POINTS: ReadonlyArray<{ x: number; y: number; size: number }> = [
  { x: 10, y: 13, size: 11 },
  { x: 15, y: 36, size: 8 },
  { x: 21.5, y: 61, size: 7 },
  { x: 28, y: 85, size: 11 },
  { x: 38.5, y: 62, size: 8 },
  { x: 50, y: 38, size: 12 },
  { x: 57.5, y: 55, size: 7 },
  { x: 64.5, y: 71, size: 8 },
  { x: 72, y: 85, size: 11 },
  { x: 78.5, y: 61, size: 7 },
  { x: 84.5, y: 36, size: 8 },
  { x: 90, y: 13, size: 13 },
];
const VIEW_H = 100 / 1.5;

/** 고정 시드 난수 - 렌더마다 배치가 바뀌지 않게. */
function seeded(i: number, n: number) {
  const v = Math.sin((i + 1) * 9301 + n * 49297) * 233280;
  return v - Math.floor(v);
}
/** 밤하늘 깊이: 먼 별(작고 흐림·많음), 중간 별, 가까운 별(크고 또렷·적음). 층마다 아주 느리게 다른 속도로 흐른다. */
const DEPTH_LAYERS = [
  { count: 70, min: 0.6, max: 1.2, alpha: 0.35, cls: "mc-depth-far" },
  { count: 34, min: 1, max: 1.8, alpha: 0.55, cls: "mc-depth-mid" },
  { count: 12, min: 1.6, max: 2.6, alpha: 0.8, cls: "mc-depth-near" },
].map((layer, li) => ({
  ...layer,
  stars: Array.from({ length: layer.count }, (_, i) => ({
    x: seeded(i + li * 100, 1) * 100,
    y: seeded(i + li * 100, 2) * 100,
    size: layer.min + seeded(i + li * 100, 3) * (layer.max - layer.min),
    delay: seeded(i + li * 100, 4) * 6,
    dur: 3 + seeded(i + li * 100, 5) * 5,
  })),
}));

/**
 * 그 달 자막이 다 떠오른 뒤 잠시(0.4초) 온전히 머물도록, 문구 길이에 맞춰 그 달에 머무는 시간을 정한다(최소는 기존 1.65초).
 * 새 자막은 앞 달 자막이 흐려지며 사라진 뒤(0.35초, mode="wait") 나타나고, 글자는 150ms 뒤부터 40ms 간격으로
 * 600ms씩 떠오른다(아래 RevealChars·exit 설정과 같은 값).
 */
const CAPTION_EXIT = 350;
const CAPTION_DELAY = 150;
const CAPTION_STEP = 40;
const CAPTION_DUR = 600;
const CAPTION_HOLD = 400;
function monthHold(step: number, t: Timing, reduced: boolean) {
  if (reduced) return t.month;
  const quote = TIMELINE_DATA.find((m) => m.month === step + 1)?.quote ?? "";
  const chars = quote.replace(/\s/g, "").length;
  const swap = step > 0 ? CAPTION_EXIT : 0;
  return Math.max(t.month, swap + CAPTION_DELAY + Math.max(0, chars - 1) * CAPTION_STEP + CAPTION_DUR + CAPTION_HOLD);
}

const MONTH_ABBR = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

interface SurpriseConstellationProps {
  onComplete: () => void;
}

export default function SurpriseConstellation({ onComplete }: SurpriseConstellationProps) {
  const reduced = useReducedMotion() ?? false;
  const t = reduced ? REDUCED : NORMAL;
  const [step, setStep] = useState(-1);
  // 화면을 덮고 있는 동안(사라지기 전까지)은 뒤의 배경 별 캔버스를 멈춘다.
  useStarFieldCover(step < 16);

  useEffect(() => {
    if (step >= LAST) return;
    const wait =
      step === -1 ? t.intro
      : step <= 11 ? monthHold(step, t, reduced)
      : step === 12 ? t.connect
      : step === 13 ? t.name
      : step === 14 ? t.wony
      : step === 15 ? t.thanks
      : t.fade;
    const id = window.setTimeout(() => setStep((s) => s + 1), wait);
    return () => window.clearTimeout(id);
  }, [step, t, reduced]);

  useEffect(() => {
    if (step === LAST) onComplete();
    // onComplete는 부모가 매 렌더 새로 만들 수 있어 deps에서 뺀다 - 끝나는 순간 한 번만 부른다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  if (step >= LAST) return null;

  const monthIndex = Math.min(Math.max(step, 0), 11);
  const season = seasonOf(monthIndex + 1);
  const connected = step >= 12;
  const finale = step >= 13;
  const current = step >= 0 && step <= 11 ? TIMELINE_DATA.find((m) => m.month === step + 1) : null;
  const linePoints = POINTS.map((p) => `${p.x},${(p.y * VIEW_H) / 100}`).join(" ");

  return (
    <div
      className="fixed inset-0 z-[65] flex flex-col items-center justify-center overflow-hidden bg-[#04050b] px-4 text-center"
      style={{ opacity: step === 16 ? 0 : 1, transition: `opacity ${t.fade}ms ease-in-out` }}
    >
      {/* 밤하늘 깊이 - 은하수 띠 + 세 겹의 별(먼 별일수록 작고 흐리고 느리게 흐른다) + 가장자리 어둠 */}
      <div aria-hidden className="mc-milkyway" />
      {DEPTH_LAYERS.map((layer) => (
        <div key={layer.cls} aria-hidden className={`mc-depth ${layer.cls}`} style={{ opacity: layer.alpha }}>
          {layer.stars.map((d, i) => (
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
      ))}

      {/* 계절 조명 - 네 겹을 겹쳐 두고 지금 계절만 서서히 밝힌다(opacity 전환만). */}
      {SEASONS.map((s) => (
        <div
          key={s}
          aria-hidden
          className={`mc-light mc-light-${s}`}
          style={{ opacity: !connected && step >= 0 && season === s ? 1 : 0 }}
        />
      ))}
      <div aria-hidden className="mc-vignette" />

      {/* 별자리 - 문구 자리를 고정해 두어 문구가 바뀌어도 별자리가 움직이지 않는다. */}
      <div className="mc-sky relative aspect-[3/2]">
        <div aria-hidden className={`mc-halo ${finale ? "is-on" : ""}`} />
        <svg
          aria-hidden
          viewBox={`0 0 100 ${VIEW_H}`}
          className="absolute inset-0 h-full w-full overflow-visible"
        >
          <polyline
            points={linePoints}
            pathLength={1}
            fill="none"
            stroke={GOLD}
            strokeWidth={0.3}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`mc-line ${connected ? "is-drawn" : ""}`}
            style={{ transitionDuration: `${t.connect * 0.85}ms` }}
          />
          {/* 연결이 끝나면 선을 따라 흐르는 금빛 */}
          {finale && !reduced && (
            <>
              <polyline
                points={linePoints}
                pathLength={1}
                fill="none"
                stroke="#fff3d6"
                strokeWidth={0.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mc-flow"
              />
              <polyline
                points={linePoints}
                pathLength={1}
                fill="none"
                stroke="#fff3d6"
                strokeWidth={0.55}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mc-flow mc-flow-late"
              />
            </>
          )}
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
              <span className={`mc-label font-display ${lit && !finale ? "is-lit" : ""}`} style={{ color }}>
                {MONTH_ABBR[i]}
              </span>
            </div>
          );
        })}
      </div>

      {/* 그 달의 문구 / 마무리 문구 - 높이 고정 */}
      <div className="mc-caption flex flex-col items-center justify-start">
        <AnimatePresence mode="wait">
          {current && (
            <motion.div
              key={current.month}
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, filter: "blur(6px)", transition: { duration: reduced ? 0.1 : CAPTION_EXIT / 1000 } }}
              className="flex flex-col items-center gap-2"
            >
              <span className="font-display text-[10px] tracking-[0.5em] sm:text-xs" style={{ color: STAR_COLOR[season] }}>
                {current.monthLabel}
              </span>
              <p className="caption-legible break-keep font-serif-kr text-sm tracking-[0.08em] text-text-soft sm:text-base">
                <RevealChars text={current.quote} delayMs={reduced ? 0 : CAPTION_DELAY} stepMs={CAPTION_STEP} durationMs={CAPTION_DUR} />
              </p>
            </motion.div>
          )}
          {finale && (
            <motion.div
              key="finale"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0.2 : 1, ease: "easeOut" }}
              className="flex flex-col items-center"
            >
              <p className="caption-legible flex flex-col items-center gap-1 break-keep font-serif-kr text-base text-text sm:gap-2 sm:text-xl">
                <RevealChars text="열두 달의 기억이 모여" delayMs={reduced ? 0 : 100} stepMs={55} durationMs={700} />
                <RevealChars text="하나의 이름이 되었습니다." delayMs={reduced ? 0 : 1000} stepMs={55} durationMs={700} />
              </p>
              <p className={`mc-wony font-display ${step >= 14 ? "is-on" : ""}`}>WONY</p>
              <p
                className="caption-legible break-keep font-serif-kr text-sm tracking-[0.06em] text-text-soft transition-opacity duration-[1400ms] sm:text-lg"
                style={{ opacity: step >= 15 ? 1 : 0 }}
              >
                우리의 2026년을 빛내줘서 고마워.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

const PREWARM_MS = 3400;
const PREWARM_LINE = "10,8 28,56 50,25 72,56 90,8";

/**
 * 무대 모드 시작 화면(정지 화면)에서 W 별자리와 같은 효과(계절 조명 전환, 별빛 그림자·반짝임, 금빛 선, 자막 흐림)를
 * 화면에 드러나지 않게(투명도 0.5% - 밝기 한 단계 미만) 한 번 그려 둔다. 브라우저가 이 효과들의 GPU 셰이더를 처음 만들 때 생기는 멈칫함(측정: 첫 재생
 * W 3~5월에 0.2초 안팎 끊김 여러 번)을 움직임이 없는 시작 화면으로 옮긴다. 약 3.4초 뒤 스스로 사라진다.
 */
export function ConstellationPrewarm() {
  const reduced = useReducedMotion() ?? false;
  const [phase, setPhase] = useState(0);
  const [done, setDone] = useState(false);
  const capRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reduced) return;
    const timers = [
      window.setTimeout(() => setPhase(1), 50),
      window.setTimeout(() => setPhase(2), 800),
      window.setTimeout(() => setPhase(3), 1550),
      window.setTimeout(async () => {
        const el = capRef.current;
        for (let k = 0; k < 2 && el?.animate; k++) {
          const a = el.animate([{ opacity: 1, filter: "blur(0px)" }, { opacity: 0, filter: "blur(6px)" }], { duration: 350, fill: "forwards" });
          await a.finished.catch(() => {});
          a.cancel();
        }
      }, 900),
      window.setTimeout(() => setDone(true), PREWARM_MS),
    ];
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [reduced]);

  if (reduced || done) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 flex flex-col items-center justify-center overflow-hidden bg-[#04050b]"
      style={{ opacity: 0.005 }}
    >
      <div className="mc-milkyway" />
      {DEPTH_LAYERS.map((layer) => (
        <div key={layer.cls} className={`mc-depth ${layer.cls}`} style={{ opacity: layer.alpha }}>
          {layer.stars.slice(0, 6).map((d, i) => (
            <span key={i} className="mc-dust" style={{ left: `${d.x}%`, top: `${d.y}%`, width: d.size, height: d.size }} />
          ))}
        </div>
      ))}
      {SEASONS.map((s, i) => (
        <div key={s} className={`mc-light mc-light-${s}`} style={{ opacity: phase === i ? 1 : 0, transitionDuration: "700ms" }} />
      ))}
      <div className="mc-vignette" />
      <div className="mc-sky relative aspect-[3/2]">
        <div className="mc-halo is-on" />
        <svg viewBox={`0 0 100 ${VIEW_H}`} className="absolute inset-0 h-full w-full overflow-visible">
          <polyline points={PREWARM_LINE} pathLength={1} fill="none" stroke={GOLD} strokeWidth={0.3} className="mc-line is-drawn" />
          <polyline points={PREWARM_LINE} pathLength={1} fill="none" stroke="#fff3d6" strokeWidth={0.75} className="mc-flow" />
        </svg>
        {[...SEASONS.map((s) => STAR_COLOR[s]), GOLD].map((color, i) => (
          <div key={i} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${15 + i * 15}%`, top: "40%" }}>
            <span
              className={`mc-star is-lit ${i % 2 ? "is-current" : ""} ${i === 4 ? "is-gold" : ""}`}
              style={{ width: 8 + i, height: 8 + i, "--mc-color": color } as CSSProperties}
            />
            <span className="mc-label font-display is-lit" style={{ color }}>{MONTH_ABBR[i]}</span>
          </div>
        ))}
      </div>
      <div className="mc-caption flex flex-col items-center">
        <div ref={capRef} className="flex flex-col items-center gap-2">
          <span className="font-display text-[10px] tracking-[0.5em] sm:text-xs">{TIMELINE_DATA[0].monthLabel}</span>
          <p className="caption-legible break-keep font-serif-kr text-sm sm:text-base">
            <RevealChars text={TIMELINE_DATA[0].quote} delayMs={0} stepMs={40} durationMs={600} />
          </p>
        </div>
        <p className={`mc-wony font-display ${phase >= 1 ? "is-on" : ""}`}>WONY</p>
      </div>
    </div>
  );
}
