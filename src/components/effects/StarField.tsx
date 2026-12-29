"use client";

import { useEffect, useRef } from "react";
import { MAX_DPR, drawStarField } from "./starFieldDraw";

/**
 * 배경 별빛과 눈송이. 예전에는 점 112개가 각각 CSS 애니메이션이었는데, 브라우저가 애니메이션마다
 * 매 프레임 메인 스레드에서 스타일을 다시 계산해(속성과 무관 - 측정으로 확인) 가만히 있어도 CPU를
 * 계속 썼다. 같은 위치·크기·주기·곡선을 캔버스 한 장에 그려 모양은 그대로 두고 그 비용을 없앤다(그리기는 starFieldDraw.ts).
 * 12/29: 지원하는 브라우저에서는 그리기를 웹 워커(OffscreenCanvas)로 옮겼다. 메인 스레드에서 매 프레임 그리면
 * 프레임마다 문서 전체 갱신 단계가 돌아, 가만히 있어도 메인 스레드를 크게 썼다(측정: 모바일 4배 저속 /statistics
 * 187ms/s → 그리기 멈춤 시 8ms/s). 지원하지 않으면 기존처럼 메인 스레드에서 그린다. 화면 결과는 같다.
 */
/**
 * 화면 전체를 불투명하게 덮는 연출(히든 페이지 오프닝·별자리·인물)이 떠 있는 동안에는 배경 별이 보이지 않으므로
 * 캔버스 그리기를 멈춘다(덮개가 사라지기 시작하면 다시 그린다). 별 위치는 경과 시간으로 계산해 이어져도 튀지 않는다.
 */
let coverCount = 0;
const coverListeners = new Set<() => void>();
export function useStarFieldCover(active: boolean) {
  useEffect(() => {
    if (!active) return;
    coverCount += 1;
    coverListeners.forEach((l) => l());
    return () => {
      coverCount -= 1;
      coverListeners.forEach((l) => l());
    };
  }, [active]);
}

/** OffscreenCanvas 2D를 워커로 넘길 수 있는 브라우저인지. */
function canUseWorker(canvas: HTMLCanvasElement) {
  try {
    return (
      typeof Worker !== "undefined" &&
      typeof OffscreenCanvas !== "undefined" &&
      typeof canvas.transferControlToOffscreen === "function" &&
      new OffscreenCanvas(1, 1).getContext("2d") !== null
    );
  } catch {
    return false;
  }
}

/** 캔버스는 한 번만 워커로 넘길 수 있다 - 개발 모드에서 효과가 두 번 실행돼도 같은 워커를 다시 쓴다. */
const canvasWorkers = new WeakMap<HTMLCanvasElement, { worker: Worker; terminateTimer: number }>();

export default function StarField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const size = () => ({ width: canvas.clientWidth, height: canvas.clientHeight, dpr: Math.min(window.devicePixelRatio || 1, MAX_DPR) });

    // ── 워커 경로 ──
    const existing = canvasWorkers.get(canvas);
    if (existing || canUseWorker(canvas)) {
      let worker: Worker;
      if (existing) {
        window.clearTimeout(existing.terminateTimer);
        worker = existing.worker;
      } else {
        worker = new Worker(new URL("./starField.worker.ts", import.meta.url), { type: "module" });
        const offscreen = canvas.transferControlToOffscreen();
        worker.postMessage({ type: "init", canvas: offscreen, ...size(), animate: !motionQuery.matches }, [offscreen]);
        canvasWorkers.set(canvas, { worker, terminateTimer: 0 });
      }
      let last = size();
      const syncPause = () => {
        worker.postMessage({ type: coverCount > 0 || document.visibilityState === "hidden" ? "pause" : "resume" });
      };
      const onResize = () => {
        const next = size();
        if (next.width === last.width && next.height === last.height && next.dpr === last.dpr) return;
        last = next;
        worker.postMessage({ type: "resize", ...next });
      };
      const onMotion = () => worker.postMessage({ type: "motion", animate: !motionQuery.matches });
      coverListeners.add(syncPause);
      syncPause();
      window.addEventListener("resize", onResize);
      document.addEventListener("visibilitychange", syncPause);
      motionQuery.addEventListener("change", onMotion);
      return () => {
        coverListeners.delete(syncPause);
        window.removeEventListener("resize", onResize);
        document.removeEventListener("visibilitychange", syncPause);
        motionQuery.removeEventListener("change", onMotion);
        worker.postMessage({ type: "pause" });
        // 같은 캔버스로 곧바로 다시 실행되면(개발 모드) 이어서 쓰고, 아니면 정리한다.
        const entry = canvasWorkers.get(canvas);
        if (entry) {
          entry.terminateTimer = window.setTimeout(() => {
            worker.terminate();
            canvasWorkers.delete(canvas);
          }, 1000);
        }
      };
    }

    // ── 메인 스레드 경로(워커·OffscreenCanvas 미지원) ──
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let width = 0;
    let height = 0;
    let frame = 0;
    const startedAt = performance.now();

    /** 캔버스 크기가 실제로 바뀌었는지 - resize 이벤트가 와도 크기가 같으면 버퍼를 다시 만들지 않는다. */
    const resize = () => {
      const { width: w, height: h, dpr } = size();
      const bw = Math.round(w * dpr);
      const bh = Math.round(h * dpr);
      width = w;
      height = h;
      if (canvas.width === bw && canvas.height === bh) return false;
      canvas.width = bw;
      canvas.height = bh;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return true;
    };

    const draw = (now: number) => drawStarField(ctx, width, height, (now - startedAt) / 1000, !motionQuery.matches);

    const loop = (now: number) => {
      if (coverCount > 0) {
        frame = 0;
        return;
      }
      draw(now);
      frame = requestAnimationFrame(loop);
    };

    const start = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      resize();
      if (motionQuery.matches) draw(performance.now());
      else frame = requestAnimationFrame(loop);
    };

    // 덮개가 모두 사라지면 다시 그리기 시작한다(덮여 있는 동안에는 loop가 스스로 멈춘다).
    const onCoverChange = () => {
      if (coverCount === 0 && !frame && !motionQuery.matches) frame = requestAnimationFrame(loop);
    };
    coverListeners.add(onCoverChange);

    // 크기가 같으면(모바일 주소창 등으로 resize만 오는 경우) 다시 그리지 않는다 - 다음 프레임이 그대로 이어 그린다.
    // 버퍼를 새로 만든 경우에만(내용이 지워지므로) 즉시 한 번 그린다.
    const onResize = () => {
      if (resize()) draw(performance.now());
    };

    start();
    window.addEventListener("resize", onResize);
    motionQuery.addEventListener("change", start);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
      motionQuery.removeEventListener("change", start);
      coverListeners.delete(onCoverChange);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-bg">
      {/* 위쪽에서 내려오는 은은한 금빛. 끝을 여러 단계로 천천히 줄여, 경계가 사각형처럼 보이지 않게 한다. */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_-10%,rgba(255,230,167,0.075)_0%,rgba(255,230,167,0.055)_22%,rgba(255,230,167,0.03)_42%,rgba(255,230,167,0.012)_60%,transparent_76%)]" />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
