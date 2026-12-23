"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { getFanArtImageUrl, getFanArtThumb } from "@/lib/fanArt";
import { isLowPowerDevice } from "@/lib/lowPower";
import { useInstantMotion } from "@/lib/useInstantMotion";
import type { FanArt } from "@/lib/types";

/**
 * "모두의 별" - 갤러리의 모든 작품(목록용 경량 썸네일)이 화면 곳곳(보이는 카드는 그 자리)에서 날아와
 * 하나의 큰 별 모양 모자이크로 모인다. 별 칸이 작품 수보다 많으면 남는 칸은 금빛 별가루로 채운다.
 * 다 모이면 별 뒤로 빛이 번지고 문구가 떠오른다. 별 안의 작품을 누르면 그 작품의 점등 감상으로
 * 이어진다. 작품 수는 실제 승인 작품 수로 계산하며, 작가 수로 표현하지 않는다.
 */

interface FanArtStarMosaicProps {
  arts: FanArt[];
  open: boolean;
  onClose: () => void;
  /** 별 안의 작품을 눌렀을 때 - 그 칸의 화면 위치를 함께 넘긴다. */
  onSelect: (index: number, origin: DOMRect) => void;
}

const FLY_S = 1.35;
const STAGGER_S = 0.028;
const EASE = [0.22, 1, 0.36, 1] as const;

function pseudoRandom(seed: number) {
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
function depthInStar(x: number, y: number) {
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
function buildStarCells(n: number) {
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
          exit={{ opacity: 0, transition: { duration: 0.45 } }}
          transition={{ duration: instant ? 0 : 0.5 }}
          onClick={onClose}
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

          {layout.tiles.map((tile) => {
            const art = tile.artIndex !== null ? arts[tile.artIndex] : null;
            const common = {
              initial: tile.from,
              animate: { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 },
              transition: instant ? { duration: 0 } : { duration: FLY_S, ease: EASE, delay: tile.delay },
              style: { left: tile.left, top: tile.top, width: tile.size, height: tile.size },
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
                {...common}
                whileHover={formed ? { scale: 1.12, zIndex: 2 } : undefined}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!formed) return;
                  onSelect(tile.artIndex!, e.currentTarget.getBoundingClientRect());
                }}
                className="absolute overflow-hidden bg-[#0d0c12] shadow-[0_4px_14px_-6px_rgba(0,0,0,0.9)] ring-1 ring-star/25"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- 목록용 경량 썸네일(없으면 원본)로 만드는 모자이크 칸 */}
                <img
                  src={thumb?.src ?? getFanArtImageUrl(art.image_path)}
                  alt=""
                  draggable={false}
                  className="h-full w-full object-cover"
                />
              </motion.button>
            );
          })}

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
            <p className="text-[11px] tracking-[0.12em] text-text-soft/70">작품을 누르면 크게 볼 수 있습니다</p>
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
