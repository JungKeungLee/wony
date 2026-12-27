"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { fetchApprovedLetters } from "@/lib/letters";
import type { Letter } from "@/lib/types";

/** 별이 모두 켜지는 데 걸리는 시간(초) - 편지 수에 비례하되 너무 짧거나 길지 않게. 한 별이 켜지는 길이(CSS msg-star-ignite)는 1.6초. */
function lightingSeconds(n: number) {
  return Math.min(9, Math.max(4.5, n * 0.24));
}
const IGNITE_TAIL_S = 1.4;
/** 모든 별이 켜진 뒤 가운데 문구("우리가 보낸 마음 하나하나가…")만 보여 주는 시간 - 무대 모드에서 메시지 연출 전. */
const TRIBUTE_S = 6;

/**
 * 무대 모드 메시지 연출 타이밍(초). 자동 스크롤이 이 구간에 오면 멈추고, 별 하나가 밝아지며 그 별의
 * 메시지가 밤하늘에 떠올랐다 사라지기를 몇 번 반복한 뒤 다시 자동 스크롤로 넘긴다.
 * 메시지별 표시 시간은 글자 수에 비례(읽을 시간 확보)하고, 전체가 SHOW_BUDGET_S 안에 들어오도록 고른다.
 */
const SHOW_INTRO_S = 1.4;
const SHOW_OUTRO_S = 1.6;
const SHOW_GAP_S = 0.9;
const SHOW_BUDGET_S = 44;
const SHOW_MAX_MESSAGES = 6;
/** 이보다 긴 메시지는 방송 화면 한가운데에 띄우기엔 길어 연출에서만 뺀다(별을 눌러서는 그대로 볼 수 있다). */
const SHOW_MAX_CHARS = 180;

/** 글자 수에 따른 표시 시간 - 초당 약 9글자를 읽는다고 보고 5~12초 사이. */
function readSeconds(text: string) {
  return Math.min(12, Math.max(5, 3.5 + text.length * 0.11));
}

/** StarField/SurpriseOpening과 동일한 골든 앵글 의사난수 - 서버/클라이언트 렌더가 항상 같다. */
function pseudoRandom(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * 별빛 색온도 - 푸른 흰색부터 주황빛까지(실제 밤하늘처럼 흰색·연노랑이 가장 많다). [r, g, b, 비중]
 * 기존 금빛 분위기에 맞게 따뜻한 쪽을 조금 더 둔다.
 */
const STAR_TEMPERATURES: [number, number, number, number][] = [
  [205, 222, 255, 0.14],
  [244, 246, 255, 0.24],
  [255, 244, 224, 0.3],
  [255, 226, 180, 0.21],
  [255, 204, 150, 0.11],
];

function pickTemperature(r: number): string {
  let acc = 0;
  for (const [cr, cg, cb, w] of STAR_TEMPERATURES) {
    acc += w;
    if (r < acc) return `${cr},${cg},${cb}`;
  }
  const last = STAR_TEMPERATURES[STAR_TEMPERATURES.length - 1];
  return `${last[0]},${last[1]},${last[2]}`;
}

interface MessageStar {
  letter: Letter;
  left: number;
  top: number;
  size: number;
  baseOpacity: number;
  /** 별빛 색(r,g,b) - 색온도. */
  color: string;
  /** 가장 밝은 몇 개만 아주 옅은 십자 빛살을 단다. */
  bright: boolean;
  delay: number;
  duration: number;
  /** 이 별이 켜지는 시각(초, 점등 시작 기준). */
  lightDelay: number;
  /** 2027 메시지가 있는 편지인지 - 있으면 눌러서 메시지를 볼 수 있다. */
  hasMessage: boolean;
}

/**
 * 공개 편지 한 통당 별 하나. 기존 5×3 칸 배치(칸마다 별 하나 + 칸 안에서 살짝 흔들기)를 그대로 쓰고,
 * 편지가 15통을 넘으면 같은 비율로 칸 수만 늘린다(15통 이하면 기존 배치와 똑같다).
 */
function layoutStars(letters: Letter[]): MessageStar[] {
  const n = letters.length;
  const cols = n <= 15 ? 5 : Math.ceil(Math.sqrt((n * 5) / 3));
  const rows = n <= 15 ? 3 : Math.ceil(n / cols);
  const stepX = 90 / cols;
  const stepY = 87 / rows;
  const cells = Array.from({ length: cols * rows }, (_, index) => index);
  for (let index = cells.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [cells[index], cells[other]] = [cells[other], cells[index]];
  }
  // 켜지는 순서는 위치와 무관하게 섞는다. 처음엔 천천히, 갈수록 촘촘하게.
  const order = letters.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const lightAt = new Array<number>(n);
  const total = lightingSeconds(n);
  order.forEach((starIndex, k) => {
    lightAt[starIndex] = n <= 1 ? 0 : total * Math.pow(k / (n - 1), 0.78);
  });

  return letters.map((letter, i) => ({
    letter,
    left: 7 + (cells[i] % cols) * stepX + Math.random() * stepX * (12 / 18),
    top: 8 + Math.floor(cells[i] / cols) * stepY + Math.random() * stepY * (20 / 29),
    lightDelay: lightAt[i],
    hasMessage: !!(letter.message_2027 && letter.message_2027.trim()),
    // 밝기(등급) - 어두운 별이 많고 밝은 별은 드물게. 크기·불투명도가 함께 커진다.
    size: 1.7 + Math.pow(pseudoRandom(i * 5.3 + 3), 1.6) * 2.9,
    baseOpacity: 0.6 + Math.pow(pseudoRandom(i * 5.3 + 3), 1.6) * 0.4,
    color: pickTemperature(pseudoRandom(i * 6.1 + 4)),
    bright: Math.pow(pseudoRandom(i * 5.3 + 3), 1.6) > 0.62,
    delay: pseudoRandom(i * 7.9 + 5) * 3,
    duration: 3.5 + pseudoRandom(i * 8.8 + 6) * 3,
  }));
}

interface ShowItem {
  /** stars 배열 안의 위치 - 이 별이 밝아진다. */
  starIndex: number;
  text: string;
  seconds: number;
}

/**
 * 연출에 쓸 메시지를 무작위로 고른다. 같은 사람(익명이 아니면 닉네임 기준)의 메시지는 하나만,
 * 전체 길이가 SHOW_BUDGET_S를 넘지 않는 범위에서 최대 SHOW_MAX_MESSAGES개.
 */
function pickShow(stars: MessageStar[]): ShowItem[] {
  const order = stars.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const seenAuthors = new Set<string>();
  const picked: ShowItem[] = [];
  let total = SHOW_INTRO_S + SHOW_OUTRO_S;
  for (const starIndex of order) {
    if (picked.length >= SHOW_MAX_MESSAGES) break;
    const letter = stars[starIndex].letter;
    const text = (letter.message_2027 ?? "").trim();
    if (!text || text.length > SHOW_MAX_CHARS) continue;
    const author = letter.is_anonymous ? `anon:${letter.id}` : `name:${letter.nickname.trim()}`;
    if (seenAuthors.has(author)) continue;
    const seconds = readSeconds(text);
    if (total + seconds + SHOW_GAP_S > SHOW_BUDGET_S) continue;
    seenAuthors.add(author);
    picked.push({ starIndex, text, seconds });
    total += seconds + SHOW_GAP_S;
  }
  return picked;
}

interface SurpriseMessageStarsProps {
  /** 무대 모드에서 자동 스크롤이 움직이는 중인지 - true일 때 이 구간에 도착하면 메시지 연출을 시작한다. */
  stageAutoScrolling?: boolean;
  /** 진행자가 스페이스/버튼으로 멈췄는지 - 연출 중이면 메시지 진행도 그 자리에서 멈춘다. */
  held?: boolean;
  /** 연출 시작(자동 스크롤을 멈춘다) / 끝(자동 스크롤을 다시 진행한다). */
  onShowStart?: () => void;
  onShowEnd?: () => void;
}

/**
 * "2027 메시지 별빛" - 공개(승인)된 편지 한 통당 금빛 별 하나(개수는 그때그때 조회, PC·모바일 동일).
 * 구간이 화면에 들어오면 별이 하나씩 켜지고, 모두 켜지면 가운데에 "우리가 보낸 마음 하나하나가…" 문구가 떠오른다.
 * 무대 모드에서는 자동 스크롤이 이 구간에서 멈춘 뒤 점등 → 문구 → 2027 메시지 연출 순으로 이어진다.
 * 2027 메시지가 있는 별은 기존처럼 눌러서 메시지를 볼 수 있다.
 * 새 편지 테이블 없이 기존 letters 데이터를 그대로 쓰고, 메시지 카드는 항상 한 번에 하나만 연다.
 */
export default function SurpriseMessageStars({
  stageAutoScrolling = false,
  held = false,
  onShowStart,
  onShowEnd,
}: SurpriseMessageStarsProps) {
  const prefersReducedMotion = useReducedMotion();
  const [stars, setStars] = useState<MessageStar[] | null>(null);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  /** 무대 연출: null이면 대기/끝, 아니면 진행 중인 단계(-1 도입, 0..n-1 메시지, n 마무리). */
  const [showItems, setShowItems] = useState<ShowItem[] | null>(null);
  const [showStep, setShowStep] = useState<number | null>(null);
  const showStartedRef = useRef(false);
  /** 별 구간 한가운데의 1px 표식 - 이 지점이 화면 세로 가운데 띠에 오면 연출을 시작한다(메시지가 화면 중앙에 오게). */
  const fieldCenterRef = useRef<HTMLSpanElement>(null);
  const onShowStartRef = useRef(onShowStart);
  const onShowEndRef = useRef(onShowEnd);
  useEffect(() => {
    onShowStartRef.current = onShowStart;
    onShowEndRef.current = onShowEnd;
  });

  /** 점등 - lit: 시작했는지, allLit: 마지막 별까지 켜졌는지(가운데 문구 표시). */
  const [lit, setLit] = useState(false);
  const [allLit, setAllLit] = useState(false);
  const fieldRef = useRef<HTMLDivElement>(null);
  // 별 구간은 편지를 받아온 뒤에야 그려지므로, 그때(stars가 생긴 뒤) 관찰을 시작한다.
  const [fieldInView, setFieldInView] = useState(false);
  useEffect(() => {
    const el = fieldRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setFieldInView(entry.isIntersecting), { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [stars]);
  // 일반 방문(무대 자동 스크롤이 아닐 때): 별 구간이 화면에 들어오면 바로 켠다. 무대 모드는 아래 연출이 켠다.
  if (stars && stars.length > 0 && !lit && fieldInView && !stageAutoScrolling) setLit(true);
  useEffect(() => {
    if (!lit || !stars) return;
    const ms = prefersReducedMotion ? 200 : (lightingSeconds(stars.length) + IGNITE_TAIL_S) * 1000;
    const id = window.setTimeout(() => setAllLit(true), ms);
    return () => window.clearTimeout(id);
  }, [lit, stars, prefersReducedMotion]);

  useEffect(() => {
    let cancelled = false;

    fetchApprovedLetters()
      .then((letters) => {
        if (cancelled) return;
        setStars(layoutStars(letters));
      })
      .catch(() => {
        if (!cancelled) setStars([]);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // 무대 모드: 별 구간이 화면 세로 가운데 띠에 들어오면 한 번만 연출을 시작한다(메시지가 없으면 그냥 지나간다).
  useEffect(() => {
    const el = fieldCenterRef.current;
    if (!stageAutoScrolling || !stars || stars.length === 0 || !el || showStartedRef.current) return;
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || showStartedRef.current) return;
        const items = pickShow(stars);
        showStartedRef.current = true;
        observer.disconnect();
        // 이미 다 켜져 있으면(직접 스크롤로 먼저 본 경우) 메시지 연출만, 아니면 점등(-3) → 가운데 문구(-2)부터
        if (allLit && items.length === 0) return;
        setLit(true);
        setShowItems(items);
        setShowStep(allLit ? -1 : -3);
        onShowStartRef.current?.();
      },
      { rootMargin: "-48% 0px -48% 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [stageAutoScrolling, stars, allLit]);

  // 단계 진행 - 진행자가 멈추면(held) 남은 시간을 기억했다가 다시 진행할 때 이어서 센다.
  const remainingRef = useRef<{ step: number; ms: number } | null>(null);
  useEffect(() => {
    if (showStep === null || !showItems || held) return;
    const n = showItems.length;
    const fullMs =
      showStep === -3
        ? prefersReducedMotion
          ? 300
          : (lightingSeconds(stars?.length ?? 0) + IGNITE_TAIL_S) * 1000
        : showStep === -2
          ? TRIBUTE_S * 1000
          : showStep === -1
        ? SHOW_INTRO_S * 1000
        : showStep === n
          ? SHOW_OUTRO_S * 1000
          : (showItems[showStep].seconds + SHOW_GAP_S) * 1000;
    // 같은 단계를 멈췄다 다시 진행할 때만 남은 시간을 이어서 쓴다.
    const remembered = remainingRef.current;
    const waitMs = remembered && remembered.step === showStep ? remembered.ms : fullMs;
    remainingRef.current = null;
    const startedAt = performance.now();
    const timer = window.setTimeout(() => {
      if (showStep >= n || (showStep === -2 && n === 0)) {
        setShowStep(null);
        onShowEndRef.current?.();
      } else {
        setShowStep(showStep + 1);
      }
    }, waitMs);
    return () => {
      window.clearTimeout(timer);
      // 이 단계의 남은 시간을 기억한다 - 단계가 바뀌면 step이 달라 쓰이지 않는다.
      remainingRef.current = { step: showStep, ms: Math.max(0, waitMs - (performance.now() - startedAt)) };
    };
  }, [showStep, showItems, held, stars, prefersReducedMotion]);

  if (!stars || stars.length === 0) return null;

  const active = activeIndex !== null ? stars[activeIndex] : null;
  const showing = showStep !== null && showItems !== null;
  const currentItem = showing && showStep >= 0 && showStep < showItems.length ? showItems[showStep] : null;
  const litStar = currentItem ? currentItem.starIndex : null;
  const messageKey = currentItem ? `msg-${showStep}` : null;
  /** 메시지 연출 단계(도입·메시지·마무리) - 점등·가운데 문구 단계는 아니다. */
  const messagePhase = showing && showStep >= -1;
  const tributeVisible = allLit && !messagePhase;

  return (
    <section className="relative flex min-h-svh flex-col overflow-x-clip items-center justify-center gap-10 px-6 py-24 text-center">
      <div ref={fieldRef} className={`msg-star-field relative h-72 w-full max-w-xl sm:h-80 lg:max-w-3xl ${lit ? "is-lit" : ""}`}>
        <span ref={fieldCenterRef} aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 h-px" />
        {stars.map((star, i) => {
          const isLit = litStar === i;
          const dimmed = messagePhase && !isLit;
          const starStyle = {
            left: `${star.left}%`,
            top: `${star.top}%`,
            opacity: dimmed ? 0.35 : 1,
            "--d": `${star.lightDelay.toFixed(2)}s`,
          } as React.CSSProperties;
          const starClass = `msg-star-button absolute flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center transition-opacity duration-1000 ${lit ? "" : "pointer-events-none"}`;
          const content = (
            <>
              {/* 메시지가 떠오르는 동안 그 별 뒤로 번지는 빛(정지 그라데이션 + 투명도만 바뀐다). */}
              {showing && (
                <span
                  aria-hidden
                  className="pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(255,230,167,0.55)_0%,rgba(255,214,140,0.15)_38%,transparent_70%)] transition-opacity duration-1000"
                  style={{ opacity: isLit ? 1 : 0 }}
                />
              )}
              {/* 켜지는 순간 번지는 빛(한 번만, 그 별의 색) */}
              <span
                aria-hidden
                className="msg-star-flash pointer-events-none absolute left-1/2 top-1/2 -ml-8 -mt-8 h-16 w-16 rounded-full"
                style={{ background: `radial-gradient(circle, rgba(${star.color},0.7) 0%, rgba(${star.color},0.16) 38%, transparent 70%)` }}
              />
              {/* 별빛 - 둥근 빛점 + 번짐(밝은 별만 옅은 십자 빛살). 아이콘 모양 없이 실제 밤하늘의 별처럼. */}
              <span aria-hidden className="msg-star-glyph relative flex items-center justify-center">
                <span
                  className={`msg-star-twinkle relative flex items-center justify-center ${isLit ? "is-focus" : ""}`}
                  style={{ "--tw": `${star.duration.toFixed(1)}s`, "--tw-d": `${star.delay.toFixed(1)}s` } as React.CSSProperties}
                >
                  {star.bright && (
                    <>
                      <span
                        className="absolute h-px"
                        style={{
                          width: star.size * 9,
                          opacity: star.baseOpacity * 0.7,
                          background: `linear-gradient(to right, transparent, rgba(${star.color},0.75), transparent)`,
                        }}
                      />
                      <span
                        className="absolute w-px"
                        style={{
                          height: star.size * 9,
                          opacity: star.baseOpacity * 0.7,
                          background: `linear-gradient(to bottom, transparent, rgba(${star.color},0.75), transparent)`,
                        }}
                      />
                    </>
                  )}
                  <span
                    className="relative rounded-full"
                    style={{
                      width: star.size,
                      height: star.size,
                      opacity: star.baseOpacity,
                      background: `rgb(${star.color})`,
                      boxShadow: `0 0 ${(star.size * 1.6).toFixed(1)}px ${(star.size * 0.5).toFixed(1)}px rgba(${star.color},0.85), 0 0 ${(star.size * 5).toFixed(1)}px ${(star.size * 1.4).toFixed(1)}px rgba(${star.color},0.28)`,
                    }}
                  />
                </span>
              </span>
            </>
          );
          return star.hasMessage ? (
            <button
              key={star.letter.id}
              type="button"
              onClick={() => setActiveIndex(i)}
              aria-label="2027년에 남긴 메시지"
              className={starClass}
              style={starStyle}
            >
              {content}
            </button>
          ) : (
            <span key={star.letter.id} aria-hidden className={starClass} style={starStyle}>
              {content}
            </span>
          );
        })}

        {/* 무대 모드 메시지 - 카드 없이 밤하늘 한가운데에 글자가 떠오른다. 뒤의 옅은 어둠은 별 위에서도 글자가 읽히게 한다. */}
        <AnimatePresence>
          {(messagePhase || tributeVisible) && (
            <motion.div
              key="show-veil"
              aria-hidden
              className="pointer-events-none absolute -inset-x-[10%] -inset-y-[15%] bg-[radial-gradient(ellipse_55%_45%_at_50%_50%,rgba(5,7,16,0.72),transparent_75%)]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.2 }}
            />
          )}
        </AnimatePresence>
        {/* 모든 별이 켜지면 떠오르는 가운데 문구 - 무대 메시지가 나오는 동안만 잠시 비켜 준다 */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-2">
          <div className={`msg-tribute flex flex-col items-center gap-4 ${tributeVisible ? "is-shown" : ""}`}>
            <p className="font-serif-kr break-keep text-lg leading-[1.9] text-text [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] sm:text-2xl sm:leading-[1.9] lg:text-[28px]">
              우리가 보낸 마음 하나하나가
              <br />
              워니의 밤하늘을 밝히는 별이 되었습니다.
            </p>
            <p className="font-display text-[11px] tracking-[0.35em] text-star/75 [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] sm:text-xs">
              {stars.length} LETTERS · {stars.length} STARS
            </p>
          </div>
        </div>
        <div aria-live="polite" className="pointer-events-none absolute inset-0 flex items-center justify-center px-2">
          <AnimatePresence mode="wait">
            {currentItem && messageKey && (
              <motion.div
                key={messageKey}
                className="flex max-w-2xl flex-col items-center gap-4"
                // 큰 글자에 흐림(blur) 전환을 쓰면 첫 장면에서 프레임이 끊겨, 투명도와 아주 작은 떠오름만 쓴다.
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8, transition: { duration: 0.8, ease: "easeIn" } }}
                transition={{ duration: 1.3, ease: "easeOut", delay: 0.35 }}
              >
                <p className="font-serif-kr whitespace-pre-wrap break-keep text-lg [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] leading-[1.8] text-text [overflow-wrap:anywhere] sm:text-2xl sm:leading-[1.75] lg:text-[28px]">
                  {currentItem.text}
                </p>
                <p className="text-[11px] tracking-[0.2em] text-star/80 [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] sm:text-xs">— 어느 워냥이의 메시지</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <AnimatePresence>
        {active && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={() => setActiveIndex(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              onClick={(e) => e.stopPropagation()}
              className="flex w-full max-w-sm flex-col items-center gap-4 border border-star/25 bg-bg-soft px-8 py-10 text-center"
            >
              <span aria-hidden className="text-lg text-star">
                ✦
              </span>
              <p className="font-serif-kr whitespace-pre-wrap text-base leading-relaxed text-text sm:text-lg">
                {active.letter.message_2027}
              </p>
              <p className="text-[11px] tracking-[0.1em] text-text-soft/70">
                — 어느 워냥이의 메시지
              </p>
              <button
                type="button"
                onClick={() => setActiveIndex(null)}
                className="mt-2 border border-white/15 px-6 py-2 text-xs tracking-[0.15em] text-text-soft transition-colors hover:border-star hover:text-star"
              >
                닫기
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
