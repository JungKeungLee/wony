"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { isLowPowerDevice } from "@/lib/lowPower";
import { useBodyScrollLock, useEscapeKey } from "@/lib/useModalBehavior";

/**
 * 별빛 전시관으로 들어가는 문 - "모두의 별 보기"를 누르면 밤하늘 한가운데에 금빛 별이 떠오르고,
 * 그 별을 직접 눌러야 전시관으로 넘어간다.
 *
 * 1) idle   : 가운데 별이 숨 쉬듯 빛난다(누르기 전에는 아무 일도 일어나지 않는다).
 * 2) burst  : 별이 금빛 조각으로 흩어졌다가
 * 3) gather : 다시 가운데로 모이고
 * 4) bloom  : 모인 빛이 크게 번지며 화면을 덮는 순간 onEnter(전시관이 뒤에서 열린다) → 빛이 걷히며 onDone.
 *
 * 조각은 PC 56개 / 저사양 32개의 span이며 CSS 애니메이션(transform/opacity)만 쓴다. 연출이 끝나면 통째로 사라진다.
 */

interface FanArtStarPortalProps {
  open: boolean;
  /** 이 문이 뒤 페이지 스크롤을 막을지 - 전시관이 열리는 순간 false로 넘겨 잠금을 전시관에 그대로 넘긴다
   * (두 잠금이 겹쳤다가 풀리는 순서에 따라 스크롤이 잠긴 채 남는 일을 막는다). */
  lockScroll: boolean;
  onCancel: () => void;
  /** 빛이 화면을 덮은 순간 - 이때 전시관을 연다(이 문 아래에 깔린다). */
  onEnter: () => void;
  /** 빛이 걷혀 문이 완전히 사라진 뒤. */
  onDone: () => void;
}

type Phase = "idle" | "burst" | "bloom";

/** burst 시작부터 조각이 다시 모일 때까지(= CSS fanart-shard 길이). */
const SHARD_MS = 2300;
/** 빛이 번져 화면을 덮을 때까지 / 그 뒤 걷힐 때까지(= CSS fanart-bloom 길이와 맞춘다). */
const BLOOM_COVER_MS = 650;
const BLOOM_TOTAL_MS = 1500;

export default function FanArtStarPortal({ open, lockScroll, onCancel, onEnter, onDone }: FanArtStarPortalProps) {
  useBodyScrollLock(open && lockScroll);
  if (!open || typeof document === "undefined") return null;
  return createPortal(<StarDoor onCancel={onCancel} onEnter={onEnter} onDone={onDone} />, document.body);
}

function StarDoor({ onCancel, onEnter, onDone }: Omit<FanArtStarPortalProps, "open" | "lockScroll">) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [reducedMotion] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const [shardCount] = useState(() => (isLowPowerDevice() ? 32 : 56));
  /** 흩어지는 반경 - 방송 화면(1920)에서 가장 넓고, 휴대폰에서는 화면 안에 머물 만큼 줄인다. */
  const [spread] = useState(() => (typeof window === "undefined" ? 1 : Math.min(1.15, Math.max(0.42, window.innerWidth / 1500))));
  const callbacks = useRef({ onEnter, onDone });
  useEffect(() => {
    callbacks.current = { onEnter, onDone };
  });
  useEscapeKey(phase === "idle", onCancel);

  // 조각마다 흩어질 방향·거리·크기·지연(고정 시드라 매번 같은 모양)
  const shards = useMemo(
    () =>
      Array.from({ length: shardCount }, (_, i) => {
        const r = (k: number) => {
          const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453;
          return v - Math.floor(v);
        };
        const angle = (i / shardCount) * Math.PI * 2 + (r(1) - 0.5) * 0.5;
        const dist = (130 + r(2) * 300) * spread;
        return {
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist * 0.82,
          size: 4 + r(3) * 8,
          rot: Math.round(r(4) * 180),
          delay: Math.round(r(5) * 120),
          diamond: r(6) < 0.55,
        };
      }),
    [shardCount, spread]
  );

  useEffect(() => {
    if (phase === "idle") return;
    const timers: number[] = [];
    if (phase === "burst") {
      timers.push(window.setTimeout(() => setPhase("bloom"), reducedMotion ? 200 : SHARD_MS));
    } else {
      timers.push(window.setTimeout(() => callbacks.current.onEnter(), reducedMotion ? 100 : BLOOM_COVER_MS));
      timers.push(window.setTimeout(() => callbacks.current.onDone(), reducedMotion ? 400 : BLOOM_TOTAL_MS));
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [phase, reducedMotion]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="모두의 별"
      className={`fanart-door fixed inset-0 z-[70] flex select-none items-center justify-center overflow-hidden ${phase === "bloom" ? "is-blooming" : ""}`}
    >
      <div
        aria-hidden
        className="fanart-door-sky pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 50% 40% at 50% 50%, rgba(255,214,140,0.08), transparent 70%)," +
            "radial-gradient(ellipse 120% 90% at 50% 45%, #0b1024 0%, #06070f 60%, #030306 100%)",
        }}
      />

      {/* 가운데 별 - 누르면 흩어진다 */}
      <button
        type="button"
        onClick={() => phase === "idle" && setPhase("burst")}
        disabled={phase !== "idle"}
        aria-label="별을 눌러 별빛 전시관으로 들어가기"
        className={`fanart-door-star relative flex h-28 w-28 items-center justify-center sm:h-36 sm:w-36 ${phase === "idle" ? "cursor-pointer" : "is-broken"}`}
      >
        <span aria-hidden className="teaser-star-glow absolute inset-[-70%] rounded-full" />
        <svg viewBox="0 0 100 100" className="teaser-star fanart-door-star-shape relative h-full w-full" aria-hidden>
          <defs>
            <linearGradient id="fanart-door-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fff6dc" />
              <stop offset="45%" stopColor="#ffe6a7" />
              <stop offset="100%" stopColor="#c9a35c" />
            </linearGradient>
          </defs>
          <path
            d="M50 2 C53 34 66 47 98 50 C66 53 53 66 50 98 C47 66 34 53 2 50 C34 47 47 34 50 2 Z"
            fill="url(#fanart-door-gold)"
          />
        </svg>
      </button>

      {/* 금빛 조각 - 흩어졌다가 다시 모인다 */}
      {phase !== "idle" && !reducedMotion && (
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0">
          {shards.map((s, i) => (
            <span
              key={i}
              className={`fanart-shard absolute ${s.diamond ? "rotate-45" : "rounded-full"}`}
              style={
                {
                  width: s.size,
                  height: s.size,
                  marginLeft: -s.size / 2,
                  marginTop: -s.size / 2,
                  "--x": `${s.x.toFixed(1)}px`,
                  "--y": `${s.y.toFixed(1)}px`,
                  "--r": `${s.rot}deg`,
                  animationDelay: `${s.delay}ms`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      {/* 조각이 모여드는 동안 가운데에서 커지는 빛 */}
      {phase !== "idle" && !reducedMotion && (
        <span aria-hidden className="fanart-core pointer-events-none absolute left-1/2 top-1/2 h-40 w-40 -ml-20 -mt-20 rounded-full" />
      )}

      {/* 모인 빛이 번지며 화면을 덮었다가 걷힌다 */}
      {phase === "bloom" && <span aria-hidden className="fanart-bloom pointer-events-none absolute left-1/2 top-1/2 rounded-full" />}

      <p
        className={`absolute bottom-[16%] font-serif-kr text-sm tracking-[0.2em] text-text-soft transition-opacity duration-700 sm:text-base ${phase === "idle" ? "fanart-door-hint" : "opacity-0"}`}
      >
        별을 눌러주세요
      </p>

      {phase === "idle" && (
        <button
          type="button"
          onClick={onCancel}
          aria-label="닫기"
          className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center text-2xl text-text/60 transition-colors hover:text-pink sm:right-6 sm:top-6"
        >
          ✕
        </button>
      )}
    </div>
  );
}
