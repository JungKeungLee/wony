"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { getFanArtImageUrl, getFanArtThumb } from "@/lib/fanArt";
import { isLowPowerDevice } from "@/lib/lowPower";
import { useInstantMotion } from "@/lib/useInstantMotion";
import type { FanArt } from "@/lib/types";

/**
 * "모두의 별" - 갤러리의 모든 작품(목록용 경량 썸네일)이 화면 곳곳(보이는 카드는 그 자리)에서 날아와
 * 하나의 큰 별 모양 모자이크로 모인다. 별 칸이 작품 수보다 많으면 남는 칸은 금빛 별가루로 채운다.
 * 다 모이면 별 뒤로 빛이 번지고 문구가 떠오른다. 잠시 뒤 금빛이 부드럽게 한 번 터지고, 첫 번째 작품이
 * 별 속 자리에서 화면 가운데로 커지며 점등 감상(FanArtModal)으로 이어진다. 그 전에 작품을 누르면 그 작품부터 본다. 작품 수는 실제 승인 작품 수로 계산하며, 작가 수로 표현하지 않는다.
 */

interface FanArtStarMosaicProps {
  arts: FanArt[];
  open: boolean;
  onClose: () => void;
  /** 별 안의 작품을 눌렀을 때 - 그 칸의 화면 위치를 함께 넘긴다. */
  onSelect: (index: number, origin: DOMRect) => void;
}

const FLY_S = 1.35;
/** 다 모인 별을 보여주는 시간, 금빛 터짐 길이(초). 터짐이 끝나면 첫 작품 감상으로 넘어간다. */
const HOLD_S = 1.6;
const BURST_S = 0.95;
const SPARK_COUNT = 8;
const STAGGER_S = 0.028;
const EASE = [0.22, 1, 0.36, 1] as const;

export function pseudoRandom(seed: number) {
  const v = Math.sin(seed * 12.9898) * 43758.5453;
  return v - Math.floor(v);
}

/** 위쪽을 향한 다섯 꼭짓점 별(바깥 반지름 1, 안쪽 0.5). */
const STAR_POLY = Array.from({ length: 10 }, (_, k) => {
  const a = -Math.PI / 2 + (k * Math.PI) / 5;
  const r = k % 2 === 0 ? 1 : 0.5;
  return [Math.cos(a) * r, Math.sin(a) * r] as const;
});

function insideStar(x: number, y: number) {
  let inside = false;
  for (let i = 0, j = STAR_POLY.length - 1; i < STAR_POLY.length; j = i++) {
    const [xi, yi] = STAR_POLY[i];
    const [xj, yj] = STAR_POLY[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 점에서 별 테두리까지의 거리(안쪽 깊이) - 깊은 칸부터 작품을 놓고, 테두리·꼭짓점 칸은 별가루로 채운다. */
export function depthInStar(x: number, y: number) {
  let best = Infinity;
  for (let i = 0, j = STAR_POLY.length - 1; i < STAR_POLY.length; j = i++) {
    const [ax, ay] = STAR_POLY[j];
    const [bx, by] = STAR_POLY[i];
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return best;
}

/**
 * 별 안에 들어가는 격자 칸(단위 별 기준 좌표). 작품 수보다 넉넉하게(약 1.5배) 잡아야 꼭짓점까지 별
 * 모양이 또렷해진다. 가운데 세로줄이 생기도록 가로는 0 기준으로 맞춰 좌우 대칭을 지킨다.
 */
export function buildStarCells(n: number) {
  const target = Math.max(n + 12, Math.round(n * 1.5));
  for (let s = 0.6; s > 0.02; s *= 0.97) {
    for (const shiftY of [0, 0.5]) {
      const cells: { x: number; y: number }[] = [];
      const steps = Math.ceil(1.2 / s);
      for (let i = -steps; i <= steps; i++) {
        for (let j = -steps; j <= steps; j++) {
          const x = i * s;
          const y = (j + shiftY) * s;
          if (insideStar(x, y)) cells.push({ x, y });
        }
      }
      if (cells.length >= target) return { cells, step: s };
    }
  }
  return { cells: [] as { x: number; y: number }[], step: 0.05 };
}

function findVisibleCardFrame(id: string): DOMRect | null {
  const el = document.querySelector(`[data-fanart-id="${CSS.escape(id)}"] [data-fanart-frame]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.bottom < 0 || r.top > window.innerHeight || r.width === 0) return null;
  return r;
}

type Tile = {
  key: string;
  artIndex: number | null; // null이면 금빛 별가루 칸
  left: number;
  top: number;
  size: number;
  from: { x: number; y: number; scale: number; rotate: number; opacity: number };
  delay: number;
};

export default function FanArtStarMosaic({ arts, open, onClose, onSelect }: FanArtStarMosaicProps) {
  const instant = useInstantMotion();
  /** 열려 있는 동안 창 크기가 바뀌면 배치를 다시 계산하기 위한 신호. */
  const [resizeTick, setResizeTick] = useState(0);
  /** 별이 다 모인 배치(그 배치가 지금 배치와 같을 때만 빛과 문구를 켠다). */
  const [formedLayout, setFormedLayout] = useState<object | null>(null);
  /** 금빛이 터지는 중인 배치. */
  const [burstLayout, setBurstLayout] = useState<object | null>(null);
  /** 첫 작품 감상으로 넘길 때는 모자이크를 빨리 걷어, 커지는 작품을 가리지 않게 한다. */
  const [fastExit, setFastExit] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setFastExit(false);
  }

  useEffect(() => {
    if (!open) return;
    const update = () => setResizeTick((n) => n + 1);
    window.addEventListener("resize", update);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  const layout = useMemo(() => {
    if (!open || typeof window === "undefined") return null;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const mobile = w < 640;
    const R = Math.max(120, Math.min(w * (mobile ? 0.47 : 0.4), (h - (mobile ? 190 : 210)) * 0.53));
    const cx = w / 2;
    // 별의 위아래 높이(1 + cos36°)가 가운데에 오도록 살짝 내린다.
    const cy = (mobile ? 64 : 70) + (h - (mobile ? 190 : 210)) / 2 + R * 0.1;
    const { cells, step } = buildStarCells(arts.length);
    const cellPx = step * R;
    const size = Math.max(6, cellPx - Math.max(1.5, cellPx * 0.06));
    const lowPower = isLowPowerDevice();
    // 작품은 별 안쪽 깊은 칸부터 채우고(같은 깊이끼리는 고르게 섞음), 테두리·꼭짓점 칸은 별가루가 된다.
    const order = cells
      .map((c, i) => ({ i, d: depthInStar(c.x, c.y) + pseudoRandom(i * 7.1 + 3) * step * 0.35 }))
      .sort((a, b) => b.d - a.d)
      .map((o) => o.i);
    const artOrder = order.slice(0, arts.length).sort((a, b) => pseudoRandom(a * 3.3 + 1) - pseudoRandom(b * 3.3 + 1));
    const finalOrder = [...artOrder, ...order.slice(arts.length)];
    const tiles: Tile[] = finalOrder.map((cellIndex, rank) => {
      const cell = cells[cellIndex];
      const left = cx + cell.x * R - size / 2;
      const top = cy + cell.y * R - size / 2;
      const artIndex = rank < arts.length ? rank : null;
      let from = { x: 0, y: 0, scale: 0.4, rotate: 0, opacity: 0 };
      if (!instant) {
        const card = artIndex !== null ? findVisibleCardFrame(arts[artIndex].id) : null;
        if (card) {
          from = {
            x: card.left + card.width / 2 - (left + size / 2),
            y: card.top + card.height / 2 - (top + size / 2),
            scale: Math.max(0.3, card.width / size),
            rotate: 0,
            opacity: 1,
          };
        } else {
          const a = pseudoRandom(cellIndex * 3.7 + 1) * Math.PI * 2;
          const dist = Math.max(w, h) * (0.55 + pseudoRandom(cellIndex * 5.3) * 0.25);
          from = {
            x: cx + Math.cos(a) * dist - (left + size / 2),
            y: cy + Math.sin(a) * dist - (top + size / 2),
            scale: 0.6,
            rotate: lowPower ? 0 : (pseudoRandom(cellIndex * 9.1) - 0.5) * 50,
            opacity: 0,
          };
        }
      }
      // 별 가운데에서 먼 칸부터가 아니라, 가까운 칸부터 차례로 자리를 잡는다.
      const dist = Math.hypot(cell.x, cell.y);
      return { key: `cell-${cellIndex}`, artIndex, left, top, size, from, delay: dist * 0.9 + rank * STAGGER_S * 0.35 };
    });
    return { tiles, cx, cy, R, mobile };
    // 작품 목록이 바뀌면(삭제 등) 다시 계산한다. instant는 열릴 때 기준.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, resizeTick, arts]);

  // 다 모이면 빛과 문구를 켠다.
  useEffect(() => {
    if (!layout) return;
    const maxDelay = Math.max(...layout.tiles.map((t) => t.delay));
    const timer = window.setTimeout(() => setFormedLayout(layout), instant ? 0 : (maxDelay + FLY_S) * 1000);
    return () => window.clearTimeout(timer);
  }, [layout, instant]);

  const formed = layout !== null && formedLayout === layout;
  const burst = layout !== null && burstLayout === layout;
  // 부모가 매번 새 함수를 넘겨도 터짐 → 감상 타이머가 다시 시작되지 않게 최신 콜백만 기억한다.
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  });

  // 다 모인 별을 잠시 보여준 뒤 금빛 터짐으로. 기다리는 동안 첫 작품 원본을 미리 받아 디코딩해 두어,
  // 터짐 직후 감상 화면이 열릴 때 큰 이미지 디코딩이 애니메이션과 겹치지 않게 한다.
  useEffect(() => {
    if (!formed || !layout) return;
    if (arts[0]) {
      const first = new Image();
      first.decoding = "async";
      first.src = getFanArtImageUrl(arts[0].image_path);
      first.decode().catch(() => {});
    }
    const timer = window.setTimeout(() => setBurstLayout(layout), HOLD_S * 1000);
    return () => window.clearTimeout(timer);
    // arts는 열릴 때 기준(삭제로 바뀌어도 터짐 타이머를 다시 시작하지 않는다).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formed, layout]);

  // 터짐이 끝나면 첫 번째 작품을 별 속 자리에서 감상 화면으로 넘긴다(모션 줄이기면 바로).
  useEffect(() => {
    if (!burst || arts.length === 0) return;
    const timer = window.setTimeout(() => {
      const el = document.querySelector('[data-mosaic-art="0"]');
      if (!el) return;
      setFastExit(true);
      onSelectRef.current(0, el.getBoundingClientRect());
    }, instant ? 0 : BURST_S * 1000);
    return () => window.clearTimeout(timer);
  }, [burst, arts.length, instant]);

  /** 별 칸 하나. 첫 작품(isFirstArt)만 터짐에 맞춰 떠오르고, 나머지는 묶음 투명도로 물러난다. */
  function renderTile(tile: Tile, isFirstArt: boolean) {
    const art = tile.artIndex !== null ? arts[tile.artIndex] : null;
    const settledPose = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 };
    const lifted = isFirstArt && burst;
    const common = {
      // 별가루는 날아오지 않고 제자리에서 밝아지기만 한다(움직이는 레이어 수를 줄인다).
      initial: art ? tile.from : { x: 0, y: 0, scale: 1, rotate: 0, opacity: 0 },
      animate: lifted ? { ...settledPose, scale: 1.25 } : settledPose,
      transition: instant
        ? { duration: 0 }
        : lifted
          ? { duration: 0.6, ease: "easeOut" as const }
          : { duration: FLY_S, ease: EASE, delay: tile.delay },
      style: { left: tile.left, top: tile.top, width: tile.size, height: tile.size, zIndex: lifted ? 2 : undefined },
    };
    if (!art) {
      return (
        <motion.span
          key={tile.key}
          aria-hidden
          {...common}
          className="pointer-events-none absolute bg-[radial-gradient(closest-side,rgba(255,236,196,0.5),rgba(255,226,170,0.12)_70%,transparent)]"
        />
      );
    }
    const thumb = getFanArtThumb(art.id);
    return (
      <motion.button
        key={tile.key}
        type="button"
        aria-label={`팬아트 ${tile.artIndex! + 1}번 보기`}
        data-mosaic-art={tile.artIndex!}
        {...common}
        whileHover={formed && !burst ? { scale: 1.12, zIndex: 2 } : undefined}
        // 날아오는 동안은 그림자·테두리를 빼 그리는 비용을 줄이고, 다 모인 뒤에 붙인다.
        className={`absolute overflow-hidden bg-[#0d0c12] ${formed ? "shadow-[0_4px_14px_-6px_rgba(0,0,0,0.9)] ring-1 ring-star/25" : ""}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- 목록용 경량 썸네일(없으면 원본)로 만드는 모자이크 칸 */}
        <img src={thumb?.src ?? getFanArtImageUrl(art.image_path)} alt="" draggable={false} className="h-full w-full object-cover" />
      </motion.button>
    );
  }

  const firstTile = layout?.tiles.find((t) => t.artIndex === 0) ?? null;
  // 첫 작품을 뺀 칸들은 터짐 때 다시 그리지 않는다(배치·다 모임이 바뀔 때만 새로 만든다).
  const tileEls = useMemo(() => {
    if (!layout) return null;
    const rest = layout.tiles.filter((t) => t.artIndex !== 0);
    return {
      arts: rest.filter((t) => t.artIndex !== null).map((t) => renderTile(t, false)),
      dust: rest.filter((t) => t.artIndex === null).map((t) => renderTile(t, false)),
    };
    // renderTile은 layout·arts·formed·instant만 쓴다(터짐 여부는 묶음 투명도로 처리).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, arts, formed, instant]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open && layout && (
        <motion.div
          key="fanart-star"
          role="dialog"
          aria-modal="true"
          aria-label="모두의 별"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: fastExit ? 0.18 : 0.45 } }}
          transition={{ duration: instant ? 0 : 0.5 }}
          // 작품 칸을 누르면(다 모인 뒤) 그 작품부터 감상, 빈 곳을 누르면 닫기. 칸마다 처리기를 두지 않고 여기서 한 번에 처리한다.
          onClick={(e) => {
            const tileEl = (e.target as Element).closest<HTMLElement>("[data-mosaic-art]");
            if (!tileEl) return onClose();
            if (formed) onSelect(Number(tileEl.dataset.mosaicArt), tileEl.getBoundingClientRect());
          }}
          className="fixed inset-0 z-[60] overflow-hidden bg-[#040407]/[0.97]"
        >
          {/* 다 모인 별 뒤로 번지는 빛 */}
          <motion.span
            aria-hidden
            className="pointer-events-none absolute rounded-full bg-[radial-gradient(closest-side,rgba(255,226,170,0.28),rgba(255,226,170,0.08)_55%,transparent)]"
            style={{
              left: layout.cx - layout.R * 1.5,
              top: layout.cy - layout.R * 1.5,
              width: layout.R * 3,
              height: layout.R * 3,
            }}
            initial={{ opacity: 0, scale: 0.7 }}
            animate={formed ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.7 }}
            transition={{ duration: instant ? 0 : 1.6, ease: "easeOut" }}
          />

          {/* 금빛 터짐 - 빛 원 하나, 고리 하나, 작은 빛 몇 개(transform·opacity만, 흐림 필터 없음) */}
          {burst && !instant && (
            <>
              <motion.span
                aria-hidden
                className="pointer-events-none absolute rounded-full bg-[radial-gradient(closest-side,rgba(255,238,200,0.55),rgba(255,214,140,0.16)_55%,transparent)]"
                style={{ left: layout.cx - layout.R * 1.2, top: layout.cy - layout.R * 1.2, width: layout.R * 2.4, height: layout.R * 2.4 }}
                initial={{ opacity: 0, scale: 0.45 }}
                animate={{ opacity: [0, 0.95, 0], scale: [0.45, 1.15, 1.45] }}
                transition={{ duration: BURST_S, ease: "easeOut", times: [0, 0.3, 1] }}
              />
              <motion.span
                aria-hidden
                className="pointer-events-none absolute rounded-full border border-star/60"
                style={{ left: layout.cx - layout.R * 0.5, top: layout.cy - layout.R * 0.5, width: layout.R, height: layout.R }}
                initial={{ opacity: 0.9, scale: 0.4 }}
                animate={{ opacity: 0, scale: 2.6 }}
                transition={{ duration: BURST_S, ease: [0.2, 0.7, 0.3, 1] }}
              />
              {Array.from({ length: SPARK_COUNT }, (_, k) => {
                const a = (k / SPARK_COUNT) * Math.PI * 2 + 0.3;
                const d = layout.R * (1.05 + (k % 2) * 0.3);
                return (
                  <motion.span
                    key={k}
                    aria-hidden
                    className="pointer-events-none absolute h-1.5 w-1.5 rounded-full bg-[#ffe9b8]"
                    style={{ left: layout.cx - 3, top: layout.cy - 3 }}
                    initial={{ opacity: 0, x: 0, y: 0, scale: 0.6 }}
                    animate={{ opacity: [0, 1, 0], x: Math.cos(a) * d, y: Math.sin(a) * d, scale: [0.6, 1.2, 0.5] }}
                    transition={{ duration: BURST_S, ease: "easeOut" }}
                  />
                );
              })}
            </>
          )}

          {/* 성능: 터질 때 작품·별가루 칸마다 애니메이션을 새로 시작하지 않고 두 묶음의 투명도만 바꾼다
              (작품은 0.3, 별가루는 0으로 - 칸마다 하던 것과 같은 모습·같은 시간). 첫 작품만 따로 떠오른다.
              터지는 동안에는 물러난 작품을 누르거나 호버하지 않게 한다(곧 첫 작품 감상으로 넘어간다). */}
          <motion.div
            className={`absolute inset-0 ${burst ? "pointer-events-none" : ""}`}
            initial={false}
            animate={{ opacity: burst ? 0.3 : 1 }}
            transition={{ duration: instant ? 0 : 0.6, ease: "easeOut" }}
          >
            {tileEls?.arts}
          </motion.div>
          <motion.div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            initial={false}
            animate={{ opacity: burst ? 0 : 1 }}
            transition={{ duration: instant ? 0 : 0.6, ease: "easeOut" }}
          >
            {tileEls?.dust}
          </motion.div>
          {firstTile && renderTile(firstTile, true)}

          <motion.div
            className="pointer-events-none absolute inset-x-0 flex flex-col items-center gap-2 px-6 text-center"
            style={{ top: layout.cy + layout.R * 0.86 + (layout.mobile ? 22 : 30) }}
            initial={{ opacity: 0, y: 10 }}
            animate={formed ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
            transition={{ duration: instant ? 0 : 1.1, ease: "easeOut", delay: instant ? 0 : 0.4 }}
          >
            <span className="font-display text-[10px] tracking-[0.4em] text-star/80">OUR STAR</span>
            <p className="break-keep font-serif-kr text-base text-text sm:text-xl">
              {arts.length}점의 작품이 모여 하나의 별이 되었습니다
            </p>
            <p className="text-[11px] tracking-[0.12em] text-text-soft/70">곧 첫 번째 작품부터 감상이 시작됩니다</p>
          </motion.div>

          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center text-2xl text-text/70 transition-colors hover:text-pink sm:right-6 sm:top-6"
          >
            ✕
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
