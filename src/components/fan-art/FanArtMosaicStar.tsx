"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getFanArtImageUrl, getFanArtThumb } from "@/lib/fanArt";
import { isLowPowerDevice } from "@/lib/lowPower";
import { useBodyScrollLock } from "@/lib/useModalBehavior";
import type { FanArt } from "@/lib/types";
import { buildStarCells, depthInStar, pseudoRandom } from "./FanArtStarMosaic";

/**
 * 모두의 별 - 등록된 팬아트 전부(목록용 경량 썸네일)로 만든 다섯 꼭짓점 모자이크 별. 정식 공개·미리보기 화면의
 * 감상 시작 버튼이다. 별을 누르면 별 속 작품들이 화면 밖으로 크게 펼쳐지고, 그 사이 금빛이 번지며 회전형
 * 별빛 전시관(FanArtRingGallery)으로 넘어간다.
 *
 * - 작품은 별 안쪽 깊은 칸부터 채우고, 남는 테두리·꼭짓점 칸은 금빛 별가루로 채운다(별 모양을 또렷하게).
 * - 화면에 들어오면 가운데부터 바깥쪽으로 칸이 차례로 켜진다. 이후에는 별 전체가 아주 천천히 떠 있다.
 * - 펼침 연출은 누른 순간의 칸 위치를 그대로 옮긴 고정 레이어에서 CSS transform/opacity로만 움직인다.
 */

interface FanArtMosaicStarProps {
  arts: FanArt[];
  /** 전시관이 열려 있는지 - 열리는 순간 펼침 레이어의 스크롤 잠금을 전시관에 넘긴다. */
  ringOpen: boolean;
  /** 펼친 작품들이 화면을 채운 순간 - 이때 전시관을 연다(펼침 레이어 아래에 깔린다). */
  onEnter: () => void;
}

type Phase = "idle" | "spread";

/** 누른 뒤 전시관을 여는 시각 / 펼침 레이어가 완전히 걷히는 시각(ms). CSS fanart-spread-* 길이와 맞춘다. */
const ENTER_MS = 950;
const DONE_MS = 1750;

type Tile = { key: string; artIndex: number | null; x: number; y: number; size: number; depth: number };

function useViewportWidth() {
  const [vw, setVw] = useState(1920);
  const [vh, setVh] = useState(1080);
  useLayoutEffect(() => {
    const update = () => {
      setVw(window.innerWidth);
      setVh(window.innerHeight);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return { vw, vh };
}

export default function FanArtMosaicStar({ arts, ringOpen, onEnter }: FanArtMosaicStarProps) {
  const { vw, vh } = useViewportWidth();
  const mobile = vw < 640;
  // 별 바깥 반지름(px) - 방송 화면(1920×1080)에서 화면 높이의 약 60%를 차지하도록.
  const R = Math.round(mobile ? Math.min(vw * 0.46, 230) : Math.min(vh * 0.33, 360));
  const boxW = Math.round(R * 1.96);
  const boxH = Math.round(R * 1.86);
  const cx = boxW / 2;
  const cy = R * 1.02;

  const tiles = useMemo<Tile[]>(() => {
    const { cells, step } = buildStarCells(arts.length);
    const cellPx = step * R;
    const size = Math.max(6, cellPx - Math.max(1.5, cellPx * 0.07));
    const withDepth = cells.map((c, i) => ({ c, i, d: depthInStar(c.x, c.y) + pseudoRandom(i * 7.1 + 3) * step * 0.35 }));
    const order = [...withDepth].sort((a, b) => b.d - a.d);
    const artCells = order
      .slice(0, arts.length)
      .sort((a, b) => pseudoRandom(a.i * 3.3 + 1) - pseudoRandom(b.i * 3.3 + 1));
    const dustCells = order.slice(arts.length);
    return [
      ...artCells.map((o, rank) => ({ key: `a${o.i}`, artIndex: rank, x: cx + o.c.x * R, y: cy + o.c.y * R, size, depth: Math.hypot(o.c.x, o.c.y) })),
      ...dustCells.map((o) => ({ key: `d${o.i}`, artIndex: null, x: cx + o.c.x * R, y: cy + o.c.y * R, size, depth: Math.hypot(o.c.x, o.c.y) })),
    ];
  }, [arts.length, R, cx, cy]);

  // 화면에 들어오면 칸이 가운데부터 켜진다(한 번만).
  const boxRef = useRef<HTMLButtonElement>(null);
  const [formed, setFormed] = useState(false);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || formed || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setFormed(true), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [formed]);

  // 펼침
  const [phase, setPhase] = useState<Phase>("idle");
  const [origin, setOrigin] = useState<{ left: number; top: number } | null>(null);
  const [reducedMotion] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const [lowPower] = useState(() => isLowPowerDevice());
  const onEnterRef = useRef(onEnter);
  useEffect(() => {
    onEnterRef.current = onEnter;
  });
  useBodyScrollLock(phase === "spread" && !ringOpen);
  useEffect(() => {
    if (phase !== "spread") return;
    const t1 = window.setTimeout(() => onEnterRef.current(), reducedMotion ? 0 : ENTER_MS);
    const t2 = window.setTimeout(() => setPhase("idle"), reducedMotion ? 50 : DONE_MS);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [phase, reducedMotion]);

  function start() {
    if (phase !== "idle") return;
    const r = boxRef.current?.getBoundingClientRect();
    if (!r) return;
    setOrigin({ left: r.left, top: r.top });
    setPhase("spread");
  }

  const reach = Math.max(vw, vh);

  const dust = tiles.filter((t) => t.artIndex === null || !arts[t.artIndex]);
  const tileStyle = (t: Tile) =>
    ({
      left: t.x - t.size / 2,
      top: t.y - t.size / 2,
      width: t.size,
      height: t.size,
      "--d": `${(t.depth * 0.9).toFixed(2)}s`,
    }) as React.CSSProperties;

  return (
    <>
      <button
        ref={boxRef}
        type="button"
        onClick={start}
        aria-label={`${arts.length}점의 팬아트로 만든 별 - 눌러서 별빛 전시관 감상 시작`}
        className={`fanart-mstar group relative mx-auto block ${formed ? "is-formed" : ""} ${phase === "spread" ? "opacity-0" : ""}`}
        style={{ width: boxW, height: boxH }}
      >
        <span
          aria-hidden
          className="teaser-star-glow pointer-events-none absolute rounded-full"
          style={{ left: cx - R * 1.25, top: cy - R * 1.2, width: R * 2.5, height: R * 2.5 }}
        />
        <span aria-hidden className="fanart-mstar-body absolute inset-0">
          {tiles.map((t) => {
            const art = t.artIndex !== null ? arts[t.artIndex] : null;
            if (!art) return null;
            const thumb = getFanArtThumb(art.id);
            return (
              <span key={t.key} className="fanart-mstar-tile absolute overflow-hidden" style={tileStyle(t)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- 목록용 경량 썸네일(없는 새 작품만 원본) */}
                <img
                  src={thumb?.src ?? getFanArtImageUrl(art.image_path)}
                  alt=""
                  draggable={false}
                  decoding="async"
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </span>
            );
          })}
          {/* 금빛 별가루 - 칸마다 따로 반짝이면(수십 개의 무한 애니메이션) 모바일에서 메인 스레드를 크게 쓰므로,
              세 묶음으로 나눠 묶음 단위로 엇갈려 반짝인다(보이는 반짝임은 같고 연산은 3개). */}
          {[0, 1, 2].map((g) => (
            <span key={g} className={`fanart-mstar-dustgroup fanart-mstar-dustgroup-${g} absolute inset-0`}>
              {dust
                .filter((_, i) => i % 3 === g)
                .map((t) => (
                  <span key={t.key} className="fanart-mstar-dust absolute" style={tileStyle(t)} />
                ))}
            </span>
          ))}
        </span>
      </button>
      <p className="fanart-mstar-hint mt-6 text-center font-serif-kr text-sm tracking-[0.2em] text-text-soft sm:text-base">
        별을 눌러 전시관으로 들어가세요
      </p>

      {phase === "spread" && origin && typeof document !== "undefined" &&
        createPortal(
          <div aria-hidden className={`fanart-spread fixed inset-0 z-[70] overflow-hidden ${reducedMotion ? "hidden" : ""}`}>
            <div className="fanart-spread-sky absolute inset-0 bg-[#040408]" />
            {tiles
              .filter((t) => t.artIndex !== null || !lowPower)
              .map((t, i) => {
                const art = t.artIndex !== null ? arts[t.artIndex] : null;
                // 별 가운데에서 그 칸 방향으로, 화면 밖까지 크게 펼쳐진다
                const dx = t.x - cx;
                const dy = t.y - cy;
                const len = Math.hypot(dx, dy) || 1;
                const far = reach * (0.55 + pseudoRandom(i * 4.7 + 2) * 0.45);
                const style = {
                  left: origin.left + t.x - t.size / 2,
                  top: origin.top + t.y - t.size / 2,
                  width: t.size,
                  height: t.size,
                  "--tx": `${((dx / len) * far).toFixed(0)}px`,
                  "--ty": `${((dy / len) * far).toFixed(0)}px`,
                  "--s": (art ? 3.2 + pseudoRandom(i * 2.9) * 2.4 : 1.6).toFixed(2),
                  "--rot": `${((pseudoRandom(i * 6.3) - 0.5) * 40).toFixed(0)}deg`,
                  animationDelay: `${Math.round((1 - Math.min(1, t.depth)) * 120)}ms`,
                } as React.CSSProperties;
                if (!art) return <span key={t.key} className="fanart-spread-tile fanart-mstar-dust absolute" style={style} />;
                const thumb = getFanArtThumb(art.id);
                return (
                  <span key={t.key} className="fanart-spread-tile absolute overflow-hidden" style={style}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- 같은 썸네일(이미 받아 둔 것) */}
                    <img src={thumb?.src ?? getFanArtImageUrl(art.image_path)} alt="" draggable={false} className="h-full w-full object-cover" />
                  </span>
                );
              })}
            <span
              className="fanart-spread-bloom pointer-events-none absolute rounded-full"
              style={{ left: origin.left + cx, top: origin.top + cy }}
            />
          </div>,
          document.body
        )}
    </>
  );
}
