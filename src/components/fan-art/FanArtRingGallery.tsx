"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getFanArtImageUrl, getFanArtThumb } from "@/lib/fanArt";
import { isLowPowerDevice } from "@/lib/lowPower";
import { useBodyScrollLock, useEscapeKey } from "@/lib/useModalBehavior";
import type { FanArt } from "@/lib/types";
import { useStarFieldCover } from "@/components/effects/StarField";

/**
 * 별빛 전시관 - 팬아트가 하나씩 생겨나며 둥근 전시관(링)에 걸리고, 링이 천천히 돌아간다.
 *
 * - CSS 3D(perspective + rotateY/translateZ)만 쓴다. WebGL·새 라이브러리 없음.
 * - 화면 앞쪽 일부(최대 WINDOW*2+1점)만 그린다. 작품이 많아도 링 칸 수는 MAX_SLOTS로 고정하고
 *   돌아가는 위치에 맞춰 보이는 작품만 바꿔 끼운다.
 * - 매 프레임 위치 계산은 DOM transform을 직접 바꾼다(React 다시 그리기 없음). 앞에 오는 작품 번호가
 *   바뀔 때만 React가 그릴 목록을 갱신한다.
 * - 원본 비율 유지: 목록용 썸네일 크기 정보가 있으면 그 비율, 없으면 이미지를 받은 뒤 실제 비율로 맞춘다.
 * - 조작: 좌우 버튼·← → 키·드래그(마우스)·스와이프(터치), 마우스 위치에 따라 살짝 기울어진다.
 *   작품을 누르면 기존 개별 감상(FanArtModal, 수동·자동 감상)으로 이어진다.
 */

interface FanArtRingGalleryProps {
  arts: FanArt[];
  open: boolean;
  /** 열 때 앞에 둘 작품 번호(감상을 닫고 돌아올 때 그 작품부터). */
  startIndex: number;
  /** 처음 열 때만 작품이 하나씩 생겨나는 연출을 한다. */
  playIntro: boolean;
  onClose: () => void;
  onSelect: (index: number, origin: DOMRect) => void;
}

const MAX_SLOTS = 14;
const WINDOW = 7;
const AUTO_ITEMS_PER_S = 0.16;
const IDLE_RESUME_MS = 3500;
/**
 * 처음 열 때의 서막(CSS 합성 애니메이션만): 별빛이 가운데로 모이고(0~1.1초) → 중앙 별이 빛나고(0.85~) →
 * 금빛 파동이 퍼지는(1.35~) 사이 첫 작품이 떠오른다. 이 동안에는 링 위치를 멈춰 두어, 작품이 나타날 때
 * 원래의 살짝 도는 등장이 그대로 보이게 한다.
 */
const PRELUDE_S = 1.45;
const INTRO_DELAY_S = PRELUDE_S + 0.2;
const INTRO_STAGGER_S = 0.3;
const INTRO_ITEM_S = 1.2;
const RATIO_MIN = 0.62;
const RATIO_MAX = 1.3;

function mod(n: number, m: number) {
  return ((n % m) + m) % m;
}

function useViewport() {
  const [vp, setVp] = useState({ w: 1920, h: 1080 });
  useLayoutEffect(() => {
    const update = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return vp;
}

export default function FanArtRingGallery({ arts, open, startIndex, playIntro, onClose, onSelect }: FanArtRingGalleryProps) {
  useBodyScrollLock(open);
  useEscapeKey(open, onClose);
  // 사용자가 버튼을 눌러야 열리므로(서버 렌더 때는 늘 닫힘) 열린 상태에서는 document가 있다
  if (!open || arts.length === 0 || typeof document === "undefined") return null;
  return createPortal(
    <Ring arts={arts} startIndex={startIndex} playIntro={playIntro} onClose={onClose} onSelect={onSelect} />,
    document.body
  );
}

function Ring({ arts, startIndex, playIntro, onClose, onSelect }: Omit<FanArtRingGalleryProps, "open">) {
  // 불투명한 전체 화면이 덮는 동안 뒤의 배경 별 캔버스 그리기를 멈춘다(보이지 않는 매 프레임 그리기 제거).
  useStarFieldCover(true);
  const n = arts.length;
  const slots = Math.min(n, MAX_SLOTS);
  const step = 360 / slots;
  const virtualized = n > slots;
  const { w: vw, h: vh } = useViewport();
  const mobile = vw < 640;
  const cardH = mobile ? Math.min(vh * 0.45, 400) : Math.min(vh * 0.46, 500);
  const maxCardW = Math.min(cardH * RATIO_MAX, vw * (mobile ? 0.74 : 0.36));
  // 보통 작품(세로형) 폭 + 여백을 한 칸 길이로 잡아 둥근 벽을 만든다. 작품이 적으면 너무 작아지지 않게 하한을 둔다.
  const slotW = Math.min(cardH * 0.8, maxCardW) * (mobile ? 1.12 : 1.22);
  const radius = Math.max((slotW * slots) / (2 * Math.PI), slotW * 1.1);
  const pxPerItem = mobile ? vw * 0.42 : 300;

  const [reducedMotion] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const [lowPower] = useState(() => isLowPowerDevice());
  const window_ = lowPower ? 5 : WINDOW;

  // 위치(작품 단위, 소수). target으로 부드럽게 따라간다.
  const posRef = useRef(startIndex - (playIntro && !reducedMotion ? 1.6 : 0));
  const targetRef = useRef(startIndex);
  const [front, setFront] = useState(startIndex);
  const [autoOn, setAutoOn] = useState(!reducedMotion);
  const autoRef = useRef(autoOn);
  useEffect(() => {
    autoRef.current = autoOn;
  }, [autoOn]);
  const lastInteractRef = useRef(0);
  const introStartRef = useRef(-Infinity);
  const frontRef = useRef(startIndex);
  const draggingRef = useRef(false);
  const dragRef = useRef({ x: 0, startTarget: 0, moved: 0, lastX: 0, lastT: 0, vel: 0 });
  /** 드래그를 막 끝낸 직후의 클릭(손을 뗄 때 생기는 클릭)만 무시한다. 키보드 Enter 등은 영향 없음. */
  const suppressClickUntilRef = useRef(0);
  useEffect(() => {
    const now = performance.now();
    // 처음 여는 연출이 끝날 때까지는 자동 회전을 잠시 미룬다
    lastInteractRef.current = playIntro ? now + 3500 + PRELUDE_S * 1000 : now;
    if (playIntro && !reducedMotion) introStartRef.current = now;
    // 마운트 때 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const tiltRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const itemEls = useRef(new Map<number, HTMLDivElement>());
  const ringEl = useRef<HTMLDivElement>(null);
  const [ratios, setRatios] = useState<Record<string, number>>({});

  const touch = useCallback(() => {
    lastInteractRef.current = performance.now();
  }, []);
  const go = useCallback(
    (delta: number) => {
      touch();
      targetRef.current = Math.round(targetRef.current) + delta;
    },
    [touch]
  );

  // 그릴 작품 목록(가상 번호 v → 실제 작품 번호)
  const base = front;
  const visible: number[] = [];
  if (virtualized) {
    for (let v = base - window_; v <= base + window_; v++) visible.push(v);
  } else {
    for (let i = 0; i < n; i++) visible.push(i);
  }

  // 매 프레임: 위치 따라가기 + 자동 회전 + 각 작품 transform
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const idle = now - lastInteractRef.current > IDLE_RESUME_MS;
      if (autoRef.current && idle && !draggingRef.current) targetRef.current += AUTO_ITEMS_PER_S * dt;
      const introT = (now - introStartRef.current) / 1000;
      // 서막 동안에는 링을 멈춰 둔다(작품이 떠오를 때 도는 등장이 보이게).
      const follow = reducedMotion ? 1 : introT < PRELUDE_S ? 0 : 1 - Math.pow(0.0015, dt);
      posRef.current += (targetRef.current - posRef.current) * follow;
      const pos = posRef.current;

      const nearest = Math.round(pos);
      // 서막 동안에는 번호·제목을 시작 작품 그대로 둔다(멈춰 둔 위치의 번호가 잠깐 보이지 않게).
      if (introT >= PRELUDE_S && nearest !== frontRef.current) {
        frontRef.current = nearest;
        setFront(nearest);
      }

      const t = tiltRef.current;
      t.x += (t.tx - t.x) * 0.06;
      t.y += (t.ty - t.y) * 0.06;
      if (ringEl.current) {
        ringEl.current.style.transform = `translateZ(${-radius}px) rotateX(${t.y * -4}deg) rotateY(${t.x * 7}deg)`;
      }

      itemEls.current.forEach((el, v) => {
        let delta = v - pos;
        if (!virtualized) delta = mod(delta + n / 2, n) - n / 2;
        const angle = delta * step;
        const a = Math.abs(angle);
        const fade = a <= 40 ? 1 : a >= 110 ? 0 : 1 - (a - 40) / 70;
        // 처음 열 때: 가운데 작품부터 오른쪽·왼쪽을 번갈아 하나씩, 아래에서 떠오르며 생겨난다
        const slot = Math.round(v - startIndex);
        const order = slot > 0 ? slot * 2 - 1 : -slot * 2;
        const born = Math.min(1, Math.max(0, (introT - INTRO_DELAY_S - order * INTRO_STAGGER_S) / INTRO_ITEM_S));
        const eased = born * born * (3 - 2 * born);
        const lift = (1 - eased) * 110;
        el.style.transform = `rotateY(${angle}deg) translateZ(${radius}px) translateY(${lift}px) scale(${0.6 + 0.4 * eased})`;
        el.style.opacity = String(fade * eased);
        el.style.visibility = fade * eased <= 0.01 ? "hidden" : "visible";
        el.style.zIndex = String(Math.round(1000 - a));
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [n, radius, reducedMotion, startIndex, step, virtualized]);

  // 키보드
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  // 드래그·스와이프
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    draggingRef.current = true;
    touch();
    dragRef.current = { x: e.clientX, startTarget: targetRef.current, moved: 0, lastX: e.clientX, lastT: performance.now(), vel: 0 };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!mobile) {
      tiltRef.current.tx = (e.clientX / vw - 0.5) * 2;
      tiltRef.current.ty = (e.clientY / vh - 0.5) * 2;
    }
    if (!draggingRef.current) return;
    const d = dragRef.current;
    const dx = e.clientX - d.x;
    d.moved = Math.max(d.moved, Math.abs(dx));
    const now = performance.now();
    d.vel = (e.clientX - d.lastX) / Math.max(1, now - d.lastT);
    d.lastX = e.clientX;
    d.lastT = now;
    targetRef.current = d.startTarget - dx / pxPerItem;
    touch();
  };
  const endDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const d = dragRef.current;
    if (d.moved > 6) {
      targetRef.current = Math.round(targetRef.current - (d.vel * 220) / pxPerItem);
      suppressClickUntilRef.current = performance.now() + 300;
    }
    touch();
  };
  const onCardClick = (e: React.MouseEvent<HTMLButtonElement>, v: number) => {
    if (e.timeStamp < suppressClickUntilRef.current) return;
    onSelect(mod(v, n), e.currentTarget.getBoundingClientRect());
  };

  const frontArt = arts[mod(front, n)];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="별빛 전시관"
      className="fixed inset-0 z-[60] select-none overflow-hidden bg-[#040408] text-text"
      style={{ touchAction: "pan-y" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={endDrag}
    >
      {/* 전시관 조명: 위에서 내려오는 빛, 바닥의 둥근 빛 웅덩이, 가장자리 어둠 */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 55% 45% at 50% 0%, rgba(255,226,160,0.10), transparent 70%)," +
            "radial-gradient(ellipse 60% 18% at 50% 86%, rgba(255,214,140,0.10), transparent 72%)," +
            "radial-gradient(ellipse 120% 90% at 50% 40%, #0b1024 0%, #06070f 60%, #030306 100%)",
        }}
      />
      <RingStars />
      {playIntro && !reducedMotion && <RingPrelude count={lowPower ? 10 : 18} />}

      <div className="relative z-10 flex h-full flex-col items-center">
        <div className="mt-6 flex flex-col items-center gap-1.5 text-center sm:mt-10">
          <span className="font-display text-[10px] tracking-[0.45em] text-star/80 sm:text-xs">STARLIGHT GALLERY</span>
          <span className="font-serif-kr text-sm text-text-soft sm:text-base">{n}점의 작품이 별빛 아래 걸려 있습니다</span>
        </div>

        <div className="relative w-full flex-1" style={{ perspective: `${Math.round(radius * 1.15 + 500)}px`, perspectiveOrigin: "50% 42%" }}>
          <div ref={ringEl} className="absolute left-1/2 top-1/2 h-0 w-0" style={{ transformStyle: "preserve-3d" }}>
            {visible.map((v) => {
              const art = arts[mod(v, n)];
              const thumb = getFanArtThumb(art.id);
              const ratio = Math.min(
                RATIO_MAX,
                Math.max(RATIO_MIN, ratios[art.id] ?? (thumb ? thumb.width / thumb.height : 0.8))
              );
              // 가로가 긴 작품은 옆 칸을 덮지 않게 폭을 한 칸 남짓으로 묶고 높이를 줄인다(비율은 그대로)
              const w = Math.min(cardH * ratio, maxCardW, slotW * 1.04);
              const h = w / ratio;
              const isFront = mod(v, n) === mod(front, n);
              return (
                <div
                  key={v}
                  ref={(el) => {
                    if (el) itemEls.current.set(v, el);
                    else itemEls.current.delete(v);
                  }}
                  className="absolute"
                  style={{
                    width: w,
                    height: h,
                    left: -w / 2,
                    top: -h / 2,
                    opacity: 0,
                    backfaceVisibility: "hidden",
                    willChange: "transform, opacity",
                  }}
                >
                  <button
                    type="button"
                    onClick={(e) => onCardClick(e, v)}
                    aria-label={`${mod(v, n) + 1}번째 작품 감상하기`}
                    className={`group relative block h-full w-full bg-[#0d0c12] p-2 ring-1 transition-[box-shadow] duration-700 sm:p-3 ${
                      isFront
                        ? "ring-star/45 shadow-[0_0_60px_-10px_rgba(255,214,140,0.45),0_40px_80px_-30px_rgba(0,0,0,0.95)]"
                        : "ring-white/10 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)]"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- 목록용 경량 썸네일(없으면 원본), 비율 그대로 */}
                    <img
                      src={thumb?.src ?? getFanArtImageUrl(art.image_path)}
                      alt={art.title ?? `팬아트 ${mod(v, n) + 1}`}
                      draggable={false}
                      decoding="async"
                      onLoad={(e) => {
                        if (thumb) return;
                        const img = e.currentTarget;
                        if (img.naturalWidth && img.naturalHeight) {
                          const r = img.naturalWidth / img.naturalHeight;
                          setRatios((prev) => (prev[art.id] ? prev : { ...prev, [art.id]: r }));
                        }
                      }}
                      className="h-full w-full object-contain"
                    />
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[rgba(255,236,190,0.07)] to-transparent opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mb-6 flex flex-col items-center gap-3 sm:mb-10">
          <div className="flex items-center gap-5 sm:gap-8">
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="이전 작품"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-star/30 text-xl text-star/80 transition-colors hover:border-star hover:text-star"
            >
              ‹
            </button>
            <p className="min-w-[7rem] text-center font-display text-sm tracking-[0.25em] text-text/85 tabular-nums">
              {String(mod(front, n) + 1).padStart(2, "0")} <span className="text-text-soft/50">/ {n}</span>
            </p>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="다음 작품"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-star/30 text-xl text-star/80 transition-colors hover:border-star hover:text-star"
            >
              ›
            </button>
          </div>
          {frontArt?.title && <p className="max-w-xs truncate font-serif-kr text-sm text-text-soft">{frontArt.title}</p>}
          <div className="flex items-center gap-4 text-[11px] tracking-[0.15em] text-text-soft/60">
            <button
              type="button"
              onClick={() => {
                setAutoOn((v) => !v);
                touch();
              }}
              className="transition-colors hover:text-star"
            >
              {autoOn ? "❚❚ 천천히 도는 중" : "▷ 천천히 돌기"}
            </button>
            <span aria-hidden>·</span>
            <span>{mobile ? "옆으로 밀어 넘기기 · 눌러서 감상" : "드래그 · ← → · 눌러서 감상"}</span>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onClose}
        aria-label="전시관 닫기"
        className="absolute right-3 top-3 z-20 flex h-11 w-11 items-center justify-center text-2xl text-text/70 transition-colors hover:text-pink sm:right-6 sm:top-6"
      >
        ✕
      </button>
    </div>
  );
}

/** 서막: 화면 곳곳의 별빛이 가운데로 모이고, 중앙 별이 빛난 뒤 금빛 파동이 한 번 퍼진다(한 번 재생 후 투명). */
function RingPrelude({ count }: { count: number }) {
  const sparks = Array.from({ length: count }, (_, i) => {
    const r = (k: number) => {
      const v = Math.sin((i + 1) * 91.17 + k * 37.719) * 43758.5453;
      return v - Math.floor(v);
    };
    const a = (i / count) * Math.PI * 2 + r(1) * 0.5;
    const d = 38 + r(2) * 18; // 화면 짧은 변 기준 %
    return { dx: Math.cos(a) * d, dy: Math.sin(a) * d, delay: r(3) * 0.3, size: r(4) < 0.3 ? 3 : 2 };
  });
  return (
    <div aria-hidden className="pointer-events-none absolute left-1/2 top-[46%] z-[5] h-0 w-0">
      {sparks.map((p, i) => (
        <span
          key={i}
          className="fa-prelude-spark absolute rounded-full bg-[#ffe7ae]"
          style={
            {
              width: p.size,
              height: p.size,
              left: -p.size / 2,
              top: -p.size / 2,
              "--dx": `${p.dx}vmin`,
              "--dy": `${p.dy}vmin`,
              animationDelay: `${p.delay}s`,
            } as React.CSSProperties
          }
        />
      ))}
      <span className="fa-prelude-glow absolute -left-[22vmin] -top-[22vmin] h-[44vmin] w-[44vmin] rounded-full bg-[radial-gradient(closest-side,rgba(255,236,190,0.55),rgba(255,214,140,0.18)_45%,transparent)]" />
      <span className="fa-prelude-star absolute -left-6 -top-6 flex h-12 w-12 items-center justify-center text-[40px] leading-none text-[#fff3cf] [text-shadow:0_0_18px_rgba(255,220,150,0.95),0_0_42px_rgba(255,200,120,0.6)]">
        ✦
      </span>
      <span className="fa-prelude-wave absolute -left-[30vmin] -top-[30vmin] h-[60vmin] w-[60vmin] rounded-full border border-[#ffd98c]/70 shadow-[0_0_24px_rgba(255,214,140,0.45),inset_0_0_24px_rgba(255,214,140,0.25)]" />
    </div>
  );
}

/** 배경의 작은 별(고정 위치·CSS 반짝임만). */
const RING_STARS = Array.from({ length: 34 }, (_, i) => {
  const r = (k: number) => {
    const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  return { left: r(1) * 100, top: r(2) * 62, size: r(3) < 0.2 ? 2.2 : 1.3, delay: r(4) * 6, dur: 3.5 + r(5) * 4 };
});

function RingStars() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {RING_STARS.map((s, i) => (
        <span
          key={i}
          className="teaser-twinkle absolute rounded-full bg-[#fff4d6]"
          style={{ left: `${s.left}%`, top: `${s.top}%`, width: s.size, height: s.size, animationDelay: `${s.delay}s`, animationDuration: `${s.dur}s` }}
        />
      ))}
    </div>
  );
}
