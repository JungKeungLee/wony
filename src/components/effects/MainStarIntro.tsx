"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { ALL_STAR_IDS, type StarId } from "@/context/StarCollectionContext";
import { GoldStar, StarShard } from "./starShapes";

/**
 * 메인 첫 방문 연출 타이밍(초). 약 3초.
 * 큰 금빛 별 등장(APPEAR) -> 빛이 차오름(CHARGE) -> SPLIT_AT에 일곱 조각으로 갈라져
 * 짧은 빛의 궤적을 남기며 각 수집 위치에 대응하는 메뉴로 FLY 동안 날아가고 -> 도착 지점이 한 번 반짝.
 */
const APPEAR = 0.5;
const SPLIT_AT = 1.25;
const FLY = 1.15;
const FLY_STAGGER = 0.035;
const ARRIVE_SPARK = 0.55;
export const MAIN_STAR_INTRO_TOTAL = SPLIT_AT + FLY + FLY_STAGGER * 6 + ARRIVE_SPARK;

/** 조각 하나에 붙는 빛의 궤적(뒤따르는 잔상 수와 간격). */
const TRAIL_COUNT = 4;
const TRAIL_LAG = 0.045;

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

interface Point {
  x: number;
  y: number;
}

/**
 * 조각이 날아갈 화면 좌표. PC는 메뉴 항목, 모바일처럼 메뉴가 접혀 있으면 메뉴 버튼으로 모인다.
 * 홈 조각은 기존 수집용 다이아(이미 모았으면 로고)로 간다.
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
  const toggle = center(document.querySelector('header button[aria-expanded]'));
  if (toggle) return toggle;
  return { x: window.innerWidth - 30, y: 32 };
}

interface MainStarIntroProps {
  /** 별이 나타날 기준 - WONY 제목. 별은 제목 바로 위에 뜬다. */
  anchorRef: RefObject<HTMLElement | null>;
  onDone: () => void;
}

/**
 * 메인 첫 방문에 한 번만 재생되는 "큰 별이 일곱 조각으로 흩어지는" 연출.
 * 화면 전체를 덮는 레이어지만 pointer-events가 없어 연출 중에도 메뉴를 누를 수 있다.
 * 별 수집 상태는 읽지도 바꾸지도 않는다(연출로 수집 개수가 늘지 않는다).
 */
export default function MainStarIntro({ anchorRef, onDone }: MainStarIntroProps) {
  const [origin, setOrigin] = useState<{ x: number; y: number; size: number } | null>(null);
  const [targets, setTargets] = useState<Point[] | null>(null);
  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  });

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const r = anchorRef.current?.getBoundingClientRect();
      const size = window.innerWidth < 640 ? 84 : 120;
      const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
      // 제목이 아직 살짝 아래(등장 효과)에 있어도 위쪽 여유를 두고 띄운다.
      const y = r ? Math.max(size * 0.8 + 72, r.top - size * 0.7) : window.innerHeight * 0.3;
      setOrigin({ x, y, size });
    });
    const split = window.setTimeout(() => setTargets(ALL_STAR_IDS.map(findTarget)), SPLIT_AT * 1000 - 30);
    const done = window.setTimeout(() => onDoneRef.current(), MAIN_STAR_INTRO_TOTAL * 1000);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(split);
      window.clearTimeout(done);
    };
  }, [anchorRef]);

  if (!origin) return null;
  const { x, y, size } = origin;

  return createPortal(
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[45] overflow-hidden">
      {/* 차오르는 금빛 후광 - 갈라지는 순간 한 번 확 번지고 사라진다. */}
      <motion.div
        className="absolute rounded-full"
        style={{
          left: x - size * 1.6,
          top: y - size * 1.6,
          width: size * 3.2,
          height: size * 3.2,
          background: "radial-gradient(circle, rgba(255,236,170,0.75) 0%, rgba(255,214,120,0.32) 38%, transparent 70%)",
        }}
        initial={{ opacity: 0, scale: 0.4 }}
        animate={{ opacity: [0, 0.45, 0.9, 1, 0], scale: [0.4, 0.7, 1, 1.5, 1.9] }}
        transition={{ duration: SPLIT_AT + 0.6, times: [0, 0.3, 0.68, 0.7, 1], ease: "easeOut" }}
      />

      {/* 큰 금빛 별 - 나타나 빛이 차오른 뒤 갈라지는 순간 사라진다. */}
      <motion.div
        className="absolute"
        style={{ left: x - size / 2, top: y - size / 2, width: size, height: size }}
        initial={{ opacity: 0, scale: 0.4, rotate: -18 }}
        animate={{
          opacity: [0, 1, 1, 1, 0],
          scale: [0.4, 1, 1.04, 1.14, 0.7],
          rotate: [-18, 0, 0, 0, 0],
          filter: [
            "brightness(1) drop-shadow(0 0 6px rgba(255,220,140,0.5))",
            "brightness(1) drop-shadow(0 0 10px rgba(255,220,140,0.6))",
            "brightness(1.15) drop-shadow(0 0 18px rgba(255,226,150,0.85))",
            "brightness(1.5) drop-shadow(0 0 30px rgba(255,236,180,1))",
            "brightness(1.8) drop-shadow(0 0 34px rgba(255,236,180,1))",
          ],
        }}
        transition={{
          duration: SPLIT_AT + 0.12,
          times: [0, APPEAR / (SPLIT_AT + 0.12), 0.7, SPLIT_AT / (SPLIT_AT + 0.12), 1],
          ease: "easeOut",
        }}
      >
        <GoldStar className="h-full w-full" />
      </motion.div>

      {targets &&
        targets.map((to, i) => {
          // 먼저 별 둘레로 터져 나간 뒤(burst) 곡선을 그리며 목적지로 향한다.
          const angle = (Math.PI * 2 * i) / targets.length - Math.PI / 2;
          const burst = { x: Math.cos(angle) * size * 0.75, y: Math.sin(angle) * size * 0.75 };
          const dx = to.x - x;
          const dy = to.y - y;
          const delay = i * FLY_STAGGER;
          return (
            <div key={i}>
              {Array.from({ length: TRAIL_COUNT + 1 }, (_, k) => {
                const isHead = k === 0;
                const scale = isHead ? 1 : 1 - k * 0.17;
                return (
                  <motion.div
                    key={k}
                    className={`absolute text-star ${isHead ? "" : "blur-[1.5px]"}`}
                    style={{ left: x - 9, top: y - 9, width: 18, height: 18 }}
                    initial={{ x: 0, y: 0, opacity: 0, scale: 0.3 }}
                    animate={{
                      x: [0, burst.x, dx],
                      y: [0, burst.y, dy],
                      opacity: isHead ? [0, 1, 1, 0] : [0, 0.55 - k * 0.1, 0.4 - k * 0.08, 0],
                      scale: [0.3, scale * 1.25, scale],
                      rotate: [0, 90, 180],
                    }}
                    transition={{
                      delay: delay + k * TRAIL_LAG,
                      duration: FLY,
                      times: [0, 0.22, 1],
                      ease: [[0.1, 0.8, 0.3, 1], [0.45, 0.05, 0.25, 1]],
                      opacity: { delay: delay + k * TRAIL_LAG, duration: FLY, times: [0, 0.1, 0.92, 1] },
                    }}
                  >
                    <StarShard className="h-full w-full drop-shadow-[0_0_6px_rgba(255,226,150,0.95)]" />
                  </motion.div>
                );
              })}

              {/* 도착 지점의 반짝임 - 한 번만. */}
              <motion.div
                className="absolute flex items-center justify-center text-star"
                style={{ left: to.x - 22, top: to.y - 22, width: 44, height: 44 }}
                initial={{ opacity: 0, scale: 0.3 }}
                animate={{ opacity: [0, 1, 0], scale: [0.3, 1.5, 2], rotate: [0, 45] }}
                transition={{ delay: delay + FLY - 0.05, duration: ARRIVE_SPARK, ease: "easeOut" }}
              >
                <StarShard className="h-5 w-5 drop-shadow-[0_0_10px_rgba(255,230,160,1)]" />
                <span className="absolute inset-1 rounded-full bg-[radial-gradient(circle,rgba(255,230,160,0.55),transparent_70%)]" />
              </motion.div>
            </div>
          );
        })}
    </div>,
    document.body
  );
}
