"use client";

import { useEffect, useRef } from "react";
import { isLowPowerDevice } from "@/lib/lowPower";

/**
 * 엔딩 영상 직전 전환 - "2027 메시지 별빛"이 화면 곳곳에서 떠올라 가운데로 천천히 모이고, 하나의 빛이
 * 가로로 길게 펼쳐졌다가 16:9 영상 화면으로 열린다. 그 위로 기존 엔딩 영상 오버레이가 나타난다.
 *
 * SurpriseEndingVideo가 holding 단계 시작과 함께 마운트한다(모션 줄이기면 마운트하지 않는다).
 * 타임라인(마운트 기준, ms):
 *    0 ~  500  "See you in 2027 ✦" 화면을 그대로 보여준다(기존 대기 0.5초)
 *  300 ~ 1100  별빛이 하나둘 떠오른다
 * 1000 ~ 2700  나선을 그리며 가운데로 모인다 - 모일수록 가운데 빛이 커진다
 * 2700 ~ 3100  모인 빛이 가로로 길게 펼쳐진다
 * 3100 ~ 3600  위아래로 열려 16:9 화면이 된다
 *      3600    재생 단계(기존 오버레이 1.2초 fade-in이 이 위를 덮는다), 캔버스는 함께 사라진다
 * Canvas 2D 한 장만 쓰고, 별빛은 미리 그려 둔 빛 이미지를 찍기만 해서 가볍다.
 */
const APPEAR_AT = 300;
const APPEAR_MS = 800;
const CONVERGE_AT = 1000;
const CONVERGE_END = 2700;
const LINE_END = 3100;
const PLAY_AT = 3600;
const FADE_OUT_MS = 1200;
/** SurpriseEndingVideo의 기존 대기(0.5초) 뒤에 더해지는 시간 - 합이 PLAY_AT이 된다. */
export const CONVERGENCE_TOTAL_MS = PLAY_AT - 500;

/** 2027 메시지 별빛과 같은 개수(SurpriseMessageStars의 MAX_STARS). */
const MESSAGE_STAR_COUNT = 15;
const DUST_COUNT = 90;
const DUST_COUNT_LOW = 30;

const STAR_RGB = "255,230,167";

interface Particle {
  angle: number;
  radius: number;
  size: number;
  alpha: number;
  delay: number;
  spin: number;
  twinkle: number;
  isMessage: boolean;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

function makeGlowSprite(): HTMLCanvasElement {
  const size = 64;
  const sprite = document.createElement("canvas");
  sprite.width = size;
  sprite.height = size;
  const ctx = sprite.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,250,235,1)");
    g.addColorStop(0.18, `rgba(${STAR_RGB},0.85)`);
    g.addColorStop(0.5, `rgba(${STAR_RGB},0.22)`);
    g.addColorStop(1, `rgba(${STAR_RGB},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return sprite;
}

function drawStarShape(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

export default function EndingStarConvergence({ onDone }: { onDone: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) {
      onDoneRef.current();
      return;
    }

    const lowPower = isLowPowerDevice();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1 : 2);
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = vw / 2;
    const cy = vh / 2;
    const maxR = Math.hypot(vw, vh) / 2;
    const unit = Math.min(vw, vh);
    // 기존 엔딩 영상과 같은 16:9 화면 크기(화면 안에 꽉 차게).
    const screenW = Math.min(vw, (vh * 16) / 9);
    const screenH = (screenW * 9) / 16;

    const sprite = makeGlowSprite();
    const dustCount = lowPower ? DUST_COUNT_LOW : DUST_COUNT;
    const particles: Particle[] = Array.from({ length: MESSAGE_STAR_COUNT + dustCount }, (_, i) => {
      const isMessage = i < MESSAGE_STAR_COUNT;
      return {
        angle: Math.random() * Math.PI * 2,
        // 가운데 제목 주변은 비워 두고 화면 바깥쪽에 더 많이 흩어진다.
        radius: maxR * (0.25 + Math.sqrt(Math.random()) * 0.7),
        size: isMessage ? unit * (0.012 + Math.random() * 0.008) : 1 + Math.random() * 1.6,
        alpha: isMessage ? 0.95 : 0.35 + Math.random() * 0.5,
        delay: Math.random() * 350,
        spin: (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.6),
        twinkle: Math.random() * Math.PI * 2,
        isMessage,
      };
    });

    let rafId = 0;
    const start = performance.now();

    function frame(now: number) {
      const t = now - start;
      if (!ctx || !canvas) return;
      ctx.clearRect(0, 0, vw, vh);

      // 전체 투명도 - 재생 단계부터 위에 덮이는 오버레이와 함께 사라진다.
      const outro = t > PLAY_AT ? 1 - clamp01((t - PLAY_AT) / FADE_OUT_MS) : 1;
      if (outro <= 0) {
        onDoneRef.current();
        return;
      }
      ctx.globalAlpha = outro;

      // 배경이 천천히 어두워져 별빛이 떠오르고, 이어지는 검은 영상 화면과 자연스럽게 이어진다.
      const veil = 0.55 * easeInOutCubic(clamp01((t - 500) / (CONVERGE_END - 500))) + 0.3 * clamp01((t - CONVERGE_END) / (PLAY_AT - CONVERGE_END));
      ctx.fillStyle = `rgba(3,3,10,${veil})`;
      ctx.fillRect(0, 0, vw, vh);

      ctx.globalCompositeOperation = "lighter";

      let absorbed = 0;
      for (const p of particles) {
        const appear = clamp01((t - APPEAR_AT - p.delay) / APPEAR_MS);
        if (appear <= 0) continue;
        const span = CONVERGE_END - CONVERGE_AT - p.delay;
        const prog = clamp01((t - CONVERGE_AT - p.delay) / span);
        if (prog >= 1) {
          absorbed++;
          continue;
        }
        const e = easeInOutCubic(prog);
        const r = p.radius * (1 - e);
        const a = p.angle + p.spin * e;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        const twinkle = prog > 0 ? 1 : 0.75 + 0.25 * Math.sin(t / 260 + p.twinkle);
        const alpha = p.alpha * appear * twinkle * (1 - Math.pow(prog, 6));
        const scale = 1 - 0.55 * e;

        ctx.globalAlpha = alpha * outro;
        const glow = (p.isMessage ? p.size * 3.2 : p.size * 6) * scale;
        ctx.drawImage(sprite, x - glow / 2, y - glow / 2, glow, glow);
        if (p.isMessage) {
          ctx.fillStyle = `rgba(${STAR_RGB},${0.95 * alpha * outro})`;
          drawStarShape(ctx, x, y, p.size * scale * 0.55);
        }
      }

      // 가운데 빛 - 모여든 만큼 커진다.
      const gather = absorbed / particles.length;
      const coreGrow = easeOutCubic(clamp01((t - 1500) / 1400));
      const lineProg = easeOutCubic(clamp01((t - CONVERGE_END) / (LINE_END - CONVERGE_END)));
      const openProg = easeInOutCubic(clamp01((t - LINE_END) / (PLAY_AT - LINE_END)));
      const coreFade = 1 - openProg;
      if (coreGrow > 0 && coreFade > 0) {
        const coreR = unit * (0.04 + 0.1 * coreGrow * (0.4 + 0.6 * gather));
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
        g.addColorStop(0, `rgba(255,250,235,${0.95 * coreFade})`);
        g.addColorStop(0.35, `rgba(${STAR_RGB},${0.5 * coreFade})`);
        g.addColorStop(1, `rgba(${STAR_RGB},0)`);
        ctx.globalAlpha = outro;
        ctx.fillStyle = g;
        ctx.fillRect(cx - coreR, cy - coreR, coreR * 2, coreR * 2);
      }

      // 모인 빛이 가로로 펼쳐졌다가(빛의 선) 위아래로 열려 16:9 화면이 된다.
      if (lineProg > 0) {
        const w = screenW * lineProg;
        const h = Math.max(2, screenH * openProg);
        const x0 = cx - w / 2;
        const y0 = cy - h / 2;
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = outro;
        // 화면 안쪽은 검게 - 곧 영상이 그 자리에 나타난다.
        ctx.fillStyle = `rgba(0,0,0,${0.85 * openProg})`;
        ctx.fillRect(x0, y0, w, h);
        ctx.globalCompositeOperation = "lighter";
        ctx.shadowColor = `rgba(${STAR_RGB},0.9)`;
        ctx.shadowBlur = lowPower ? 0 : 18;
        ctx.strokeStyle = `rgba(255,244,214,${0.9 - 0.4 * openProg})`;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x0, y0, w, h);
        ctx.shadowBlur = 0;
      }

      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 z-[94] h-full w-full" />;
}
