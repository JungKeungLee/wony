/// <reference lib="webworker" />
/**
 * 배경 별빛 캔버스를 메인 스레드 밖에서 그리는 워커(OffscreenCanvas).
 * 메인 스레드에서 매 프레임 그리면 브라우저가 프레임마다 문서 전체의 갱신 단계를 돌려(측정: 모바일 4배 저속에서
 * 가만히 있어도 메인 스레드 약 190ms/s) 스크롤·터치 반응과 다른 연출이 그만큼 밀렸다. 워커가 그린 프레임은
 * 합성 단계로 바로 넘어가므로 메인 스레드는 쉬고, 화면(위치·크기·주기·곡선·프레임 수)은 그대로다.
 *
 * 메시지: init(canvas·크기·dpr·animate) / resize(크기·dpr) / motion(animate) / pause / resume
 */
import { drawStarField } from "./starFieldDraw";

type InitMessage = { type: "init"; canvas: OffscreenCanvas; width: number; height: number; dpr: number; animate: boolean };
type Message =
  | InitMessage
  | { type: "resize"; width: number; height: number; dpr: number }
  | { type: "motion"; animate: boolean }
  | { type: "pause" }
  | { type: "resume" };

const scope = self as unknown as DedicatedWorkerGlobalScope;
// 워커 rAF가 없는 브라우저는 60fps 타이머로 대신한다.
const raf: (cb: (t: number) => void) => number =
  typeof scope.requestAnimationFrame === "function"
    ? scope.requestAnimationFrame.bind(scope)
    : (cb) => scope.setTimeout(() => cb(performance.now()), 1000 / 60) as unknown as number;
const caf: (id: number) => void =
  typeof scope.cancelAnimationFrame === "function" ? scope.cancelAnimationFrame.bind(scope) : (id) => scope.clearTimeout(id);

let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
let width = 0;
let height = 0;
let animate = true;
let paused = false;
let frame = 0;
const startedAt = performance.now();

function setSize(w: number, h: number, dpr: number) {
  if (!canvas || !ctx) return;
  width = w;
  height = h;
  const bw = Math.round(w * dpr);
  const bh = Math.round(h * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function draw(now: number) {
  if (ctx) drawStarField(ctx, width, height, (now - startedAt) / 1000, animate);
}

function loop(now: number) {
  frame = 0;
  if (paused || !animate) return;
  draw(now);
  frame = raf(loop);
}

function start() {
  if (frame) caf(frame);
  frame = 0;
  if (!animate) draw(performance.now());
  else if (!paused) frame = raf(loop);
}

scope.onmessage = (event: MessageEvent<Message>) => {
  const msg = event.data;
  switch (msg.type) {
    case "init":
      canvas = msg.canvas;
      ctx = canvas.getContext("2d");
      animate = msg.animate;
      setSize(msg.width, msg.height, msg.dpr);
      start();
      break;
    case "resize":
      setSize(msg.width, msg.height, msg.dpr);
      // 크기가 바뀌면 버퍼가 지워지므로 바로 한 번 그린다(애니메이션 중이면 다음 프레임도 이어진다).
      draw(performance.now());
      break;
    case "motion":
      animate = msg.animate;
      start();
      break;
    case "pause":
      paused = true;
      if (frame) caf(frame);
      frame = 0;
      break;
    case "resume":
      if (!paused) break;
      paused = false;
      start();
      break;
  }
};
