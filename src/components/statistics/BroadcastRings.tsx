"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { BROADCAST_STATS_2026 } from "@/data/broadcastStats";
import { isLowPowerDevice } from "@/lib/lowPower";

/**
 * 방송 나이테 별자리 - 월별 방송 횟수(BROADCAST_STATS_2026.monthly)만 쓴다(1~11월 결산표, 12월 다시보기 기준).
 * 안쪽 고리가 1월, 바깥 고리가 11월이고, 점 하나가 방송 1회다. 화면에 들어오면 안쪽 고리부터
 * 차례로(고리 안에서는 12시 방향부터 시계 방향으로) 점이 켜지고, 가운데 숫자가 켜진 점 수만큼
 * 함께 올라간다. 고리를 가리키거나(PC) 누르면(모바일) 그 달의 방송 횟수를 보여준다.
 *
 * Canvas 2D 한 장으로 그리고, 켜지는 동안(약 4.5초)만 그린 뒤 멈춘다(계속 도는 애니메이션 없음).
 * 모션 줄이기면 처음부터 다 켜진 상태, 저사양이면 빛 번짐 없이 점만 그린다.
 */

const MONTHS = BROADCAST_STATS_2026.monthly;
const TOTAL = BROADCAST_STATS_2026.broadcastCount;
const RING_COUNT = MONTHS.length;
const LAST_MONTH = MONTHS[MONTHS.length - 1].month;

/** 타이밍(ms) */
const RING_GAP = 330;
const RING_SWEEP = 900;
const DOT_FADE = 420;
const TOTAL_MS = (RING_COUNT - 1) * RING_GAP + RING_SWEEP + DOT_FADE;

const STAR_RGB = "255, 230, 167";

function pseudoRandom(seed: number) {
  const v = Math.sin(seed * 12.9898) * 43758.5453;
  return v - Math.floor(v);
}

type Dot = { x: number; y: number; ring: number; startAt: number };

function buildDots(size: number) {
  const c = size / 2;
  const r0 = size * 0.15;
  const rMax = size * 0.47;
  const step = (rMax - r0) / RING_COUNT;
  const dots: Dot[] = [];
  const radii: number[] = [];
  MONTHS.forEach((m, ring) => {
    const r = r0 + (ring + 0.5) * step;
    radii.push(r);
    // 이웃한 고리끼리 반 칸씩 엇갈려 놓아 점이 방사형 줄로 서지 않고 고리로 읽히게 한다.
    const offset = ring % 2 === 1 ? Math.PI / m.broadcasts : 0;
    for (let k = 0; k < m.broadcasts; k++) {
      const a = -Math.PI / 2 + offset + (k / m.broadcasts) * Math.PI * 2;
      const jitter = (pseudoRandom(ring * 97 + k * 13) - 0.5) * step * 0.14;
      dots.push({
        x: c + Math.cos(a) * (r + jitter),
        y: c + Math.sin(a) * (r + jitter),
        ring,
        startAt: ring * RING_GAP + (k / m.broadcasts) * RING_SWEEP,
      });
    }
  });
  return { dots, radii, step, c, r0, rMax };
}

function makeGlowSprite(px: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const g = ctx.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
  g.addColorStop(0, `rgba(${STAR_RGB}, 0.55)`);
  g.addColorStop(0.35, `rgba(${STAR_RGB}, 0.16)`);
  g.addColorStop(1, `rgba(${STAR_RGB}, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, px, px);
  return canvas;
}

export default function BroadcastRings() {
  const prefersReducedMotion = useReducedMotion();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);
  const [focusRing, setFocusRing] = useState<number | null>(null);
  /** 다 켜졌는지 - 그 뒤에만 고리 선택을 받는다. */
  const [done, setDone] = useState(false);
  const progressRef = useRef(0); // 지금까지 흐른 시간(ms), 완료 후엔 TOTAL_MS
  const drawRef = useRef<(() => void) | null>(null);
  const focusRef = useRef<number | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const lowPower = isLowPowerDevice();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let layout = buildDots(1);
    let size = 1;
    let sprite: HTMLCanvasElement | null = null;
    let dotR = 2;

    function resize() {
      size = wrap!.clientWidth;
      canvas!.width = Math.round(size * dpr);
      canvas!.height = Math.round(size * dpr);
      canvas!.style.width = `${size}px`;
      canvas!.style.height = `${size}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      layout = buildDots(size);
      dotR = Math.max(1.4, Math.min(2.8, layout.step * 0.2));
      sprite = lowPower ? null : makeGlowSprite(Math.round(dotR * 9 * dpr));
    }

    function draw() {
      const t = progressRef.current;
      const focus = focusRef.current;
      ctx!.clearRect(0, 0, size, size);

      // 고리 안내선(아주 옅게)
      ctx!.lineWidth = 1;
      layout.radii.forEach((r, ring) => {
        const ringStarted = t >= ring * RING_GAP;
        const base = ringStarted ? 0.11 : 0.04;
        ctx!.strokeStyle = `rgba(${STAR_RGB}, ${focus === ring ? 0.22 : base})`;
        ctx!.beginPath();
        ctx!.arc(layout.c, layout.c, r, 0, Math.PI * 2);
        ctx!.stroke();
      });

      let lit = 0;
      for (const d of layout.dots) {
        const local = (t - d.startAt) / DOT_FADE;
        if (local <= 0) continue;
        lit++;
        const p = Math.min(1, local);
        // 켜지는 순간 살짝 더 밝았다가(반짝) 제 밝기로 가라앉는다.
        const flash = p < 1 ? Math.sin(p * Math.PI) * 0.6 : 0;
        const dim = focus !== null && focus !== d.ring ? 0.28 : 1;
        const alpha = Math.min(1, (0.78 * p + flash) * dim);
        if (sprite) {
          const s = dotR * 9;
          ctx!.globalAlpha = alpha * (focus === d.ring ? 1 : 0.8);
          ctx!.drawImage(sprite, d.x - s / 2, d.y - s / 2, s, s);
        }
        ctx!.globalAlpha = alpha;
        ctx!.fillStyle = focus === d.ring ? "#fff6dc" : `rgb(${STAR_RGB})`;
        ctx!.beginPath();
        ctx!.arc(d.x, d.y, dotR * (1 + flash * 0.5), 0, Math.PI * 2);
        ctx!.fill();
      }
      ctx!.globalAlpha = 1;
      if (countRef.current && focusRef.current === null) countRef.current.textContent = String(lit);
    }
    drawRef.current = draw;

    resize();
    let raf = 0;
    let started = false;
    let startTime = 0;

    function finish() {
      progressRef.current = TOTAL_MS;
      draw();
      setDone(true);
    }

    function frame(now: number) {
      progressRef.current = now - startTime;
      draw();
      if (progressRef.current < TOTAL_MS) raf = requestAnimationFrame(frame);
      else finish();
    }

    function start() {
      if (started) return;
      started = true;
      if (prefersReducedMotion) {
        finish();
        return;
      }
      startTime = performance.now();
      raf = requestAnimationFrame(frame);
    }

    draw();
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          start();
          io.disconnect();
        }
      },
      { threshold: 0.4 }
    );
    io.observe(wrap);

    const ro = new ResizeObserver(() => {
      if (wrap.clientWidth === size) return;
      resize();
      draw();
    });
    ro.observe(wrap);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
    };
  }, [prefersReducedMotion]);

  // 고리 선택이 바뀌면 다시 그린다(켜지는 중이면 다음 프레임에서 반영된다).
  useEffect(() => {
    focusRef.current = focusRing;
    if (done) drawRef.current?.();
  }, [focusRing, done]);

  function ringAt(clientX: number, clientY: number): number | null {
    const wrap = wrapRef.current;
    if (!wrap) return null;
    const rect = wrap.getBoundingClientRect();
    const size = rect.width;
    const dist = Math.hypot(clientX - rect.left - size / 2, clientY - rect.top - size / 2);
    const r0 = size * 0.15;
    const step = (size * 0.47 - r0) / RING_COUNT;
    const ring = Math.floor((dist - r0) / step);
    return ring >= 0 && ring < RING_COUNT ? ring : null;
  }

  const focused = focusRing !== null ? MONTHS[focusRing] : null;

  return (
    <section className="mx-auto max-w-4xl px-6 pb-20">
      <p className="mb-3 text-center font-display text-xs tracking-[0.4em] text-star">THE RINGS OF 2026</p>
      <p className="mb-8 break-keep text-center font-serif-kr text-base text-text sm:text-lg">
        {TOTAL}번의 방송이 한 해의 나이테가 되었습니다
      </p>

      <div
        ref={wrapRef}
        className={`relative mx-auto aspect-square w-full max-w-[520px] select-none ${done ? "cursor-pointer" : ""}`}
        onPointerMove={(e) => {
          if (!done || e.pointerType !== "mouse") return;
          setFocusRing(ringAt(e.clientX, e.clientY));
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setFocusRing(null);
        }}
        onClick={(e) => {
          if (!done) return;
          const ring = ringAt(e.clientX, e.clientY);
          setFocusRing((prev) => (ring === prev ? null : ring));
        }}
        role="img"
        aria-label={`2026년 1월부터 ${LAST_MONTH}월까지 방송 ${TOTAL}회를 월별 고리로 나타낸 그림. ${MONTHS.map(
          (m) => `${m.month}월 ${m.broadcasts}회`
        ).join(", ")}`}
      >
        <canvas ref={canvasRef} className="absolute inset-0" aria-hidden />
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          {focused ? (
            <>
              <span className="font-display text-[10px] tracking-[0.3em] text-star/80">{focused.month}월</span>
              <span className="font-display text-2xl tabular-nums text-text sm:text-3xl">{focused.broadcasts}</span>
              <span className="text-[10px] tracking-[0.2em] text-text-soft">회</span>
            </>
          ) : (
            <>
              <span className="font-display text-[10px] tracking-[0.3em] text-star/80">ON AIR</span>
              <span ref={countRef} className="font-display text-2xl tabular-nums text-text sm:text-3xl">
                {done || prefersReducedMotion ? TOTAL : 0}
              </span>
              <span className="text-[10px] tracking-[0.2em] text-text-soft">회</span>
            </>
          )}
        </div>
      </div>

      <p className="mt-6 break-keep text-center text-[11px] leading-relaxed text-text-soft/70 sm:text-xs">
        안쪽 고리 1월 → 바깥 고리 {LAST_MONTH}월 · 점 하나 = 방송 1회
        <br />
        월별 방송 횟수 기준 · {BROADCAST_STATS_2026.periodLabel}
        {done && <span className="hidden sm:inline"> · 고리에 마우스를 올리면 그 달의 횟수가 보입니다</span>}
        {done && <span className="sm:hidden"> · 고리를 누르면 그 달의 횟수가 보입니다</span>}
      </p>
    </section>
  );
}
