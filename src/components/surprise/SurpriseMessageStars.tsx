"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { fetchApprovedLetters } from "@/lib/letters";
import type { Letter } from "@/lib/types";

const MAX_STARS = 15;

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

interface MessageStar {
  letter: Letter;
  left: number;
  top: number;
  size: number;
  baseOpacity: number;
  delay: number;
  duration: number;
}

function layoutStars(letters: Letter[]): MessageStar[] {
  const cells = Array.from({ length: MAX_STARS }, (_, index) => index);
  for (let index = cells.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [cells[index], cells[other]] = [cells[other], cells[index]];
  }

  return letters.map((letter, i) => ({
    letter,
    left: 7 + (cells[i] % 5) * 18 + Math.random() * 12,
    top: 8 + Math.floor(cells[i] / 5) * 29 + Math.random() * 20,
    size: 12 + pseudoRandom(i * 5.3 + 3) * 6,
    baseOpacity: 0.55 + pseudoRandom(i * 6.1 + 4) * 0.3,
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
 * "2027 메시지 별빛" - 승인된 편지 중 message_2027이 채워진 것만 최신순으로 최대
 * MAX_STARS개 가져와 밤하늘의 작은 별빛으로 흩뿌려 보여준다. 새 편지 테이블은 만들지
 * 않고 기존 letters 데이터를 그대로 재활용한다. 별을 누르면 그 메시지 하나만 카드로
 * 보여주고, 목록처럼 보이지 않도록 항상 한 번에 하나만 연다.
 * 무대 모드(방송)에서는 자동 스크롤이 이 구간에 오면 잠시 멈추고, 별이 하나씩 밝아지며
 * 그 별의 메시지가 밤하늘에 글자로 떠오른다(일반 방문은 기존처럼 별을 눌러 본다).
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

  useEffect(() => {
    let cancelled = false;

    fetchApprovedLetters()
      .then((letters) => {
        if (cancelled) return;
        const withMessage = letters.filter((l) => l.message_2027 && l.message_2027.trim());
        setStars(layoutStars(withMessage.slice(0, MAX_STARS)));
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
        if (items.length === 0) return;
        setShowItems(items);
        setShowStep(-1);
        onShowStartRef.current?.();
      },
      { rootMargin: "-48% 0px -48% 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [stageAutoScrolling, stars]);

  // 단계 진행 - 진행자가 멈추면(held) 남은 시간을 기억했다가 다시 진행할 때 이어서 센다.
  const remainingRef = useRef<{ step: number; ms: number } | null>(null);
  useEffect(() => {
    if (showStep === null || !showItems || held) return;
    const n = showItems.length;
    const fullMs =
      showStep === -1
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
      if (showStep >= n) {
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
  }, [showStep, showItems, held]);

  if (!stars || stars.length === 0) return null;

  const active = activeIndex !== null ? stars[activeIndex] : null;
  const showing = showStep !== null && showItems !== null;
  const currentItem = showing && showStep >= 0 && showStep < showItems.length ? showItems[showStep] : null;
  const litStar = currentItem ? currentItem.starIndex : null;
  const messageKey = currentItem ? `msg-${showStep}` : null;

  return (
    <section className="relative flex min-h-svh flex-col overflow-x-clip items-center justify-center gap-10 px-6 py-24 text-center">
      <div className="relative h-72 w-full max-w-xl sm:h-80 lg:max-w-3xl">
        <span ref={fieldCenterRef} aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 h-px" />
        {stars.map((star, i) => {
          const isLit = litStar === i;
          const dimmed = showing && !isLit;
          return (
            <button
              key={star.letter.id}
              type="button"
              onClick={() => setActiveIndex(i)}
              aria-label="2027년에 남긴 메시지"
              className="absolute flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center transition-opacity duration-1000"
              style={{ left: `${star.left}%`, top: `${star.top}%`, opacity: dimmed ? 0.35 : 1 }}
            >
              {/* 메시지가 떠오르는 동안 그 별 뒤로 번지는 빛(정지 그라데이션 + 투명도만 바뀐다). */}
              {showing && (
                <span
                  aria-hidden
                  className="pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(255,230,167,0.55)_0%,rgba(255,214,140,0.15)_38%,transparent_70%)] transition-opacity duration-1000"
                  style={{ opacity: isLit ? 1 : 0 }}
                />
              )}
              <motion.svg
                aria-hidden
                viewBox="0 0 24 24"
                className="relative text-star drop-shadow-[0_0_4px_rgba(255,230,167,0.55)]"
                style={{ width: star.size, height: star.size }}
                animate={
                  prefersReducedMotion
                    ? undefined
                    : isLit
                      ? { opacity: 1, scale: 1.9 }
                      : { opacity: [star.baseOpacity, star.baseOpacity + 0.3, star.baseOpacity], scale: [1, 1.15, 1] }
                }
                transition={
                  isLit
                    ? { duration: 1, ease: "easeOut" }
                    : {
                        opacity: { duration: star.duration, delay: star.delay, repeat: Infinity, ease: "easeInOut" },
                        scale: { duration: star.duration, delay: star.delay, repeat: Infinity, ease: "easeInOut" },
                      }
                }
                whileHover={{ opacity: 1, scale: 1.4, transition: { duration: 0.25 } }}
              >
                <path fill="currentColor" d="M12 1.5l3.2 6.7 7.3 1.1-5.3 5.2 1.3 7.3-6.5-3.5-6.5 3.5 1.3-7.3-5.3-5.2 7.3-1.1z" />
              </motion.svg>
            </button>
          );
        })}

        {/* 무대 모드 메시지 - 카드 없이 밤하늘 한가운데에 글자가 떠오른다. 뒤의 옅은 어둠은 별 위에서도 글자가 읽히게 한다. */}
        <AnimatePresence>
          {showing && (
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
