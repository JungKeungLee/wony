"use client";

import { useId } from "react";
import { ALL_STAR_IDS, type StarId } from "@/context/StarCollectionContext";

/**
 * 별 7조각 연출에서 함께 쓰는 큰 금빛 별과, 그 별을 정확히 7조각으로 나눈 모양.
 * 첫 방문에 깨지는 별과 7번째 조각을 모았을 때 완성되는 별이 같은 도형이다.
 * 좌표는 모두 viewBox 0~100 기준이다.
 */

type Pt = [number, number];

const C = 50;
const R_OUT = 47;
const R_IN = 21;

/** 꼭짓점 10개 - 짝수는 바깥 꼭지, 홀수는 안쪽 꺾임(맨 위 꼭지부터 시계 방향). */
const P: Pt[] = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 === 0 ? R_OUT : R_IN;
  const a = (Math.PI / 5) * i - Math.PI / 2;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
});
const at = (i: number) => P[(i + 10) % 10];

/** 두 점 사이 가운데를 살짝 비튼 점 - 균열선이 자로 그은 듯 곧지 않게 한다. */
function jag(a: Pt, b: Pt, amount: number): Pt {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  return [(a[0] + b[0]) / 2 - (dy / len) * amount, (a[1] + b[1]) / 2 + (dx / len) * amount];
}

/** 꼭지 t(0~4)의 밑변(안쪽 꺾임 두 점) 위 비튼 점. */
const J: Pt[] = [0, 1, 2, 3, 4].map((t) => jag(at(2 * t - 1), at(2 * t + 1), t % 2 === 0 ? 1.8 : -1.8));
/** 가운데 오각형을 둘로 가르는 선의 꺾인 점. */
const K: Pt = [52, 47.5];

/** 7조각: 꼭지 5개 + 가운데 오각형을 둘로 나눈 2개. 조각들을 합치면 별 전체와 정확히 같다. */
export const STAR_PIECES: Pt[][] = [
  ...[0, 1, 2, 3, 4].map((t) => [at(2 * t - 1), at(2 * t), at(2 * t + 1), J[t]]),
  [at(1), J[1], at(3), J[2], at(5), J[3], K],
  [J[3], at(7), J[4], at(9), J[0], at(1), K],
];

/** 조각들의 경계 = 균열선. 번지는 순서대로 나열한다. */
export const STAR_CRACKS: Pt[][] = [
  [at(1), K, J[3]],
  [at(-1), J[0], at(1)],
  [at(5), J[3], at(7)],
  [at(1), J[1], at(3)],
  [at(7), J[4], at(9)],
  [at(3), J[2], at(5)],
];

/** 조각의 무게중심(viewBox 좌표) - 조각을 날리거나 모을 때 회전·확대의 기준점. */
export const STAR_PIECE_CENTERS: Pt[] = STAR_PIECES.map((poly) => [
  poly.reduce((s, p) => s + p[0], 0) / poly.length,
  poly.reduce((s, p) => s + p[1], 0) / poly.length,
]);

const toPoints = (poly: Pt[]) => poly.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" ");
const toPath = (line: Pt[]) => `M${line.map((p) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(" L")}`;
const STAR_POINTS = toPoints(P);

/** 별 전체와 조각이 같은 위치에서 같은 빛깔이 되도록 그라데이션을 viewBox 좌표로 고정한다. */
function GoldGradient({ id }: { id: string }) {
  return (
    <defs>
      <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="50" cy="42" r="60">
        <stop offset="0%" stopColor="#fff8dc" />
        <stop offset="45%" stopColor="#ffe08a" />
        <stop offset="100%" stopColor="#e3a83a" />
      </radialGradient>
    </defs>
  );
}

/** 큰 금빛 별(오각). 크기는 감싸는 요소가 정한다. */
export function GoldStar({ className = "" }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={className} overflow="visible">
      <GoldGradient id={id} />
      <polygon points={STAR_POINTS} fill={`url(#${id})`} stroke="#fff3c4" strokeWidth="0.8" strokeLinejoin="round" />
    </svg>
  );
}

/** 별의 i번째 조각만 그린다. 별 전체와 같은 상자에 겹쳐 두면 제자리에 놓인다. */
export function GoldStarPiece({ index, className = "" }: { index: number; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={className} overflow="visible">
      <GoldGradient id={id} />
      {/* 같은 색 외곽선으로 조각 사이 이음매가 비쳐 보이지 않게 한다. */}
      <polygon
        points={toPoints(STAR_PIECES[index])}
        fill={`url(#${id})`}
        stroke={`url(#${id})`}
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * 수집 위치(StarId) -> 별 조각 번호. ALL_STAR_IDS 순서대로 고정한다
 * (home=맨 위 꼭지, timeline=오른쪽 위, archive=오른쪽 아래, statistics=왼쪽 아래,
 * letter=왼쪽 위 꼭지, fanArt=가운데 오른쪽, video=가운데 왼쪽).
 * 첫 방문 인트로에서 각 메뉴로 날아가는 조각, 그 페이지에서 줍는 조각, 완성 연출에서 합쳐지는 조각이 모두 같다.
 */
export function starPieceIndex(id: StarId): number {
  return ALL_STAR_IDS.indexOf(id);
}

/** 조각 i만 꼭 맞게 감싸는 viewBox(조각 모양 그대로 아이콘으로 쓸 때). */
function pieceViewBox(index: number) {
  const poly = STAR_PIECES[index];
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const pad = 1.2;
  const x0 = Math.min(...xs) - pad;
  const y0 = Math.min(...ys) - pad;
  const w = Math.max(...xs) + pad - x0;
  const h = Math.max(...ys) + pad - y0;
  const side = Math.max(w, h);
  // 정사각형 상자 가운데에 놓아, 조각마다 크기가 들쭉날쭉하지 않게 한다.
  return `${(x0 - (side - w) / 2).toFixed(2)} ${(y0 - (side - h) / 2).toFixed(2)} ${side.toFixed(2)} ${side.toFixed(2)}`;
}

/** 큰 별의 i번째 조각을 단독 아이콘으로 그린다(수집용 조각). 같은 그라데이션이라 빛깔도 같다. */
export function StarPieceIcon({ index, className = "" }: { index: number; className?: string }) {
  const id = useId();
  return (
    <svg viewBox={pieceViewBox(index)} aria-hidden className={className} overflow="visible" data-star-piece={index}>
      <GoldGradient id={id} />
      <polygon
        points={toPoints(STAR_PIECES[index])}
        fill={`url(#${id})`}
        stroke="#fff3c4"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 균열선 경로(viewBox 좌표의 SVG path d). */
export const STAR_CRACK_PATHS = STAR_CRACKS.map(toPath);

/** 별 조각 - 수집용 다이아와 어울리는 작은 네 갈래 빛(도착 반짝임에 쓴다). */
export function StarShard({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <path d="M12 0 L14.6 9.4 L24 12 L14.6 14.6 L12 24 L9.4 14.6 L0 12 L9.4 9.4 Z" fill="currentColor" />
    </svg>
  );
}

/** 조각 i의 polygon points 문자열(viewBox 0~100) - 조각을 한 SVG 안에 직접 그릴 때 쓴다. */
export const STAR_PIECE_POINTS = STAR_PIECES.map(toPoints);

/** 금빛 그라데이션 정의 - 직접 그리는 조각에 같은 빛깔을 입힐 때 쓴다. */
export { GoldGradient };
