"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ALL_STAR_IDS, type StarId } from "@/context/StarCollectionContext";
import { GoldStar, GoldStarPiece, STAR_CRACK_PATHS, STAR_PIECE_CENTERS, StarShard } from "./starShapes";
import { useStarFieldCover } from "@/components/effects/StarField";

/** 검은 화면 멘트. hold는 문구가 다 나타나 읽을 수 있게 된 순간부터 머무는 시간(초) - 합계 9.1초.
 * (12/29: 두 줄 문구가 끝까지 읽힌 뒤 넘어가도록 전체 연출을 약 25% 늦춤 - 기존 합계 7초) */
export const INTRO_CAPTIONS: { lines: string[]; hold: number }[] = [
  { lines: ["2026년 워니와 함께한 시간을 돌아봅니다."], hold: 1.3 },
  { lines: ["웃음이 터져 한참을 웃던 날도,", "손에 땀을 쥐고 함께 응원하던 밤도 있었어요."], hold: 2.5 },
  { lines: ["별일 없이 이야기를 나누던 날까지,", "돌아보니 다시 보고 싶은 순간들이 참 많았습니다."], hold: 2.5 },
  {
    lines: ["워니와 함께한 기억이 일곱 조각으로 흩어졌습니다.", "2026년을 되돌아보며 7개의 조각을 찾으러 떠나세요."],
    hold: 2.8,
  },
];

/** 연출 타이밍(초) - 기존(0.4/0.6/0.4/0.6/2.0/0.7/1.4/0.05/0.5) 대비 약 25% 느리게. 전체 약 16.2초 → 20.6초. */
const START_PAUSE = 0.5;
const CAPTION_IN = 0.75;
const CAPTION_OUT = 0.5;
const STAR_APPEAR = 0.75;
const SHAKE = 2.5;
const OVERLAY_FADE = 0.9;
const FLY = 1.75;
const FLY_STAGGER = 0.06;
const ARRIVE_SPARK = 0.6;
/** 균열이 하나씩 번지는 간격·길이. */
const CRACK_STAGGER = 0.27;
const CRACK_DRAW = 0.6;

/** 문구 i가 화면에 들어오기 시작하는 시각. 앞 문구가 사라진(CAPTION_OUT) 뒤에 나타난다. */
function captionTimeline() {
  const starts: number[] = [];
  let t = START_PAUSE;
  INTRO_CAPTIONS.forEach((c, i) => {
    starts.push(t);
    const readable = t + (i === 0 ? 0 : CAPTION_OUT) + CAPTION_IN;
    t = readable + c.hold;
  });
  return { starts, end: t };
}
const CAPTIONS = captionTimeline();
const STAR_AT = CAPTIONS.end + CAPTION_OUT;
const SPLIT_AT = STAR_AT + STAR_APPEAR + SHAKE;
const INTRO_TOTAL = SPLIT_AT + FLY + FLY_STAGGER * 6 + ARRIVE_SPARK;

/** 수집 위치(StarId) -> 대응하는 메뉴 주소. 홈 조각은 메뉴 대신 메인의 수집용 다이아로 간다. */
const STAR_MENU_HREF: Record<StarId, string> = {
  home: "/",
  timeline: "/timeline",
  archive: "/archive",
  statistics: "/statistics",
  letter: "/letters",
  fanArt: "/fan-art",
  video: "/videos",
};

type Point = { x: number; y: number };

/** 검은 화면에 천천히 떠오르는 옅은 별가루 - 배경 그림 한 장(정적, 매 프레임 비용 없음). 위치는 고정 의사난수. */
const INTRO_DUST = Array.from({ length: 56 }, (_, i) => {
  const r = (n: number) => {
    const v = Math.sin((i + 1) * n) * 43758.5453;
    return v - Math.floor(v);
  };
  const size = r(3.1) < 0.18 ? 1.6 : 0.9;
  const alpha = (0.25 + r(5.7) * 0.55).toFixed(2);
  return `radial-gradient(${size}px ${size}px at ${(r(1.3) * 100).toFixed(2)}% ${(r(2.9) * 100).toFixed(2)}%, rgba(255,240,205,${alpha}), transparent)`;
}).join(", ");

/**
 * 조각이 날아갈 화면 좌표. 홈 조각은 메인의 수집용 다이아(이미 모았으면 로고)로,
 * 나머지는 PC에서는 각 메뉴, 모바일처럼 메뉴가 접혀 있으면 ≡ 메뉴 버튼으로 간다.
 */
function findTarget(id: StarId): Point {
  const center = (el: Element | null): Point | null => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  if (id === "home") {
    const diamond = center(document.querySelector('main button[aria-label="숨겨진 빛"]'));
    if (diamond) return diamond;
  }
  const link = center(document.querySelector(`header nav a[href="${STAR_MENU_HREF[id]}"]`));
  if (link) return link;
  if (id === "home") {
    const logo = center(document.querySelector('header a[href="/"]'));
    if (logo) return logo;
  }
  const toggle = center(document.querySelector("header button[aria-expanded]"));
  if (toggle) return toggle;
  return { x: window.innerWidth - 30, y: 32 };
}

/** 큰 별 크기 - 화면 가로폭의 절반, 단 세로로도 별 전체가 보이게 제한한다. */
function starSize() {
  return Math.round(Math.min(window.innerWidth * 0.5, window.innerHeight * 0.72));
}

/** 처음엔 작게, 끝으로 갈수록 크게 흔들리는 떨림 키프레임. */
function shakeFrames(size: number) {
  const n = 28;
  const xs: number[] = [];
  const rs: number[] = [];
  for (let k = 0; k <= n; k++) {
    const p = k / n;
    const amp = 0.004 + 0.028 * p * p;
    const sign = k % 2 === 0 ? 1 : -1;
    xs.push(k === n ? 0 : sign * amp * size * (0.75 + ((k * 37) % 10) / 40));
    rs.push(k === n ? 0 : -sign * (0.4 + 4.5 * p * p));
  }
  return { xs, rs };
}

type Phase = "captions" | "star" | "split";

interface MainStarIntroProps {
  onDone: () => void;
}

/**
 * 메인 첫 방문에 한 번만 재생되는 연출(약 20초).
 * 검은 화면 멘트 4개(읽는 시간 합계 9.1초) -> 큰 금빛 별 등장 -> 2.5초간 점점 크게 흔들리며 금빛 균열이 번짐
 * -> 균열을 따라 정확히 7조각으로 갈라지고, 그 순간 검은 화면이 걷히며 메인과 메뉴가 드러남
 * -> 조각이 각 수집 위치에 대응하는 메뉴(홈은 다이아)로 날아가 닿는 곳마다 한 번 반짝.
 * 검은 화면이 뜨는 순간부터 '건너뛰기'로 바로 메인을 볼 수 있다. 별 수집 상태는 바꾸지 않는다.
 */
export default function MainStarIntro({ onDone }: MainStarIntroProps) {
  const [phase, setPhase] = useState<Phase>("captions");
  // 불투명한 전체 화면이 덮는 동안 뒤의 배경 별 캔버스 그리기를 멈춘다(보이지 않는 매 프레임 그리기 제거).
  useStarFieldCover(phase !== "split");
  const [caption, setCaption] = useState<number | null>(null);
  const [size] = useState(starSize);
  const [targets, setTargets] = useState<Point[] | null>(null);
  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  });

  useEffect(() => {
    const timers: number[] = [];
    const at = (sec: number, fn: () => void) => timers.push(window.setTimeout(fn, sec * 1000));
    CAPTIONS.starts.forEach((s, i) => at(s, () => setCaption(i)));
    at(CAPTIONS.end, () => setCaption(null));
    at(STAR_AT, () => setPhase("star"));
    at(SPLIT_AT, () => {
      setTargets(ALL_STAR_IDS.map(findTarget));
      setPhase("split");
    });
    at(INTRO_TOTAL, () => onDoneRef.current());
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, []);

  const skip = () => onDoneRef.current();
  const shake = shakeFrames(size);
  const vw = typeof window === "undefined" ? 0 : window.innerWidth;
  const vh = typeof window === "undefined" ? 0 : window.innerHeight;
  const box = { left: (vw - size) / 2, top: (vh - size) / 2 };

  return createPortal(
    <>
      {/* 검은 화면 - 멘트와 큰 별이 이 위에 뜨고, 별이 갈라지는 순간 걷힌다. */}
      <motion.div
        role="dialog"
        aria-label="첫 방문 인트로"
        className={`fixed inset-0 z-[60] bg-black ${phase === "split" ? "pointer-events-none" : ""}`}
        initial={{ opacity: 1 }}
        animate={{ opacity: phase === "split" ? 0 : 1 }}
        transition={{ duration: OVERLAY_FADE, ease: "easeOut" }}
      >
        {/* 어둠에 눈이 익듯 별가루가 천천히 떠오르고, 문구 뒤로 아주 옅은 온기가 번진다(스토리·타이밍 그대로). */}
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: `radial-gradient(ellipse 46% 34% at 50% 50%, rgba(255,226,160,0.07), transparent 70%), ${INTRO_DUST}`,
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 8, delay: 0.75, ease: "easeIn" }}
        />
        <div aria-live="polite" className="absolute inset-0 flex items-center justify-center px-6 text-center">
          <AnimatePresence mode="wait">
            {caption !== null && (
              <motion.div
                key={caption}
                data-caption={caption}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0, transition: { duration: CAPTION_IN, ease: "easeOut" } }}
                exit={{ opacity: 0, y: -6, transition: { duration: CAPTION_OUT, ease: "easeIn" } }}
                className="font-serif-kr flex max-w-xl break-keep flex-col gap-2 text-base leading-relaxed text-text sm:text-xl"
              >
                {INTRO_CAPTIONS[caption].lines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* 큰 금빛 별 - 나타난 뒤 점점 크게 흔들리며 균열이 번진다. */}
        {phase === "star" && (
          <motion.div
            data-intro-star
            className="absolute"
            style={{ left: box.left, top: box.top, width: size, height: size }}
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1, x: shake.xs, rotate: shake.rs }}
            transition={{
              opacity: { duration: STAR_APPEAR, ease: "easeOut" },
              scale: { duration: STAR_APPEAR, ease: [0.2, 0.9, 0.3, 1.15] },
              x: { delay: STAR_APPEAR, duration: SHAKE, ease: "linear" },
              rotate: { delay: STAR_APPEAR, duration: SHAKE, ease: "linear" },
            }}
          >
            <motion.div
              className="h-full w-full"
              initial={{ filter: "drop-shadow(0 0 18px rgba(255,220,140,0.45)) brightness(1)" }}
              animate={{ filter: "drop-shadow(0 0 40px rgba(255,226,150,0.9)) brightness(1.25)" }}
              transition={{ delay: STAR_APPEAR, duration: SHAKE, ease: "easeIn" }}
            >
              <GoldStar className="h-full w-full" />
            </motion.div>
            <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" overflow="visible" aria-hidden>
              {STAR_CRACK_PATHS.map((d, i) => (
                <motion.path
                  key={i}
                  d={d}
                  fill="none"
                  stroke="#fff6d2"
                  strokeWidth={0.9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ filter: "drop-shadow(0 0 1.5px rgba(255,214,120,1))" }}
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ delay: STAR_APPEAR + 0.25 + i * CRACK_STAGGER, duration: CRACK_DRAW, ease: "easeOut" }}
                />
              ))}
            </svg>
          </motion.div>
        )}

        {phase !== "split" && (
          <button
            type="button"
            onClick={skip}
            className="absolute bottom-6 right-5 z-10 border border-white/25 px-4 py-2 text-xs tracking-[0.2em] text-text-soft transition-colors hover:border-star hover:text-star sm:bottom-auto sm:top-6 sm:right-8"
          >
            건너뛰기
          </button>
        )}
      </motion.div>

      {/* 7조각 - 균열을 따라 갈라져 각 목적지로 날아간다. 메뉴는 그대로 누를 수 있다. */}
      {phase === "split" && targets && (
        <div aria-hidden className="pointer-events-none fixed inset-0 z-[61] overflow-hidden">
          {targets.map((to, i) => {
            const [cx, cy] = STAR_PIECE_CENTERS[i];
            const ox = box.left + (cx / 100) * size;
            const oy = box.top + (cy / 100) * size;
            const dirX = cx - 50;
            const dirY = cy - 50;
            const len = Math.hypot(dirX, dirY) || 1;
            const burst = size * 0.07;
            const bx = (dirX / len) * burst;
            const by = (dirY / len) * burst;
            const endScale = Math.min(1, Math.max(0.05, 34 / (size * 0.3)));
            const spin = (i % 2 === 0 ? 1 : -1) * (140 + i * 25);
            const delay = i * FLY_STAGGER;
            return (
              <div key={i}>
                <motion.div
                  data-intro-piece={i}
                  className="absolute"
                  style={{
                    left: box.left,
                    top: box.top,
                    width: size,
                    height: size,
                    transformOrigin: `${cx}% ${cy}%`,
                    filter: "drop-shadow(0 0 14px rgba(255,226,150,0.85))",
                  }}
                  initial={{ x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 }}
                  animate={{
                    x: [0, bx, to.x - ox],
                    y: [0, by, to.y - oy],
                    scale: [1, 1, endScale],
                    rotate: [0, spin * 0.08, spin],
                    opacity: [1, 1, 1, 0],
                  }}
                  transition={{
                    delay,
                    duration: FLY,
                    times: [0, 0.16, 1],
                    ease: [[0.2, 0.8, 0.4, 1], [0.5, 0.05, 0.3, 1]],
                    opacity: { delay, duration: FLY + 0.12, times: [0, 0.16, 0.92, 1] },
                  }}
                >
                  <GoldStarPiece index={i} className="h-full w-full" />
                </motion.div>

                {/* 도착 지점의 반짝임 - 한 번만. */}
                <motion.div
                  data-intro-arrive={i}
                  className="absolute flex items-center justify-center text-star"
                  style={{ left: to.x - 22, top: to.y - 22, width: 44, height: 44 }}
                  initial={{ opacity: 0, scale: 0.3 }}
                  animate={{ opacity: [0, 1, 0], scale: [0.3, 1.6, 2.1], rotate: [0, 45] }}
                  transition={{ delay: delay + FLY - 0.06, duration: ARRIVE_SPARK, ease: "easeOut" }}
                >
                  <StarShard className="h-5 w-5 drop-shadow-[0_0_10px_rgba(255,230,160,1)]" />
                  <span className="absolute inset-1 rounded-full bg-[radial-gradient(circle,rgba(255,230,160,0.55),transparent_70%)]" />
                </motion.div>
              </div>
            );
          })}
        </div>
      )}
    </>,
    document.body
  );
}
