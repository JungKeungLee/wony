/**
 * 배경 별빛·눈송이 그리기(순수 함수). 메인 스레드(StarField.tsx의 대체 경로)와
 * 웹 워커(starField.worker.ts, OffscreenCanvas) 양쪽에서 똑같이 쓴다 - 어느 쪽이든 결과 화면은 같다.
 * - 별: 0.25↔1 투명도, 0.85↔1.1 크기, ease-in-out. 지연 시간 전에는 CSS처럼 밝기 1·크기 1로 멈춰 있다.
 * - 눈: -8vh → 108vh 직선 낙하 + 좌우 흘림, 투명도 0 → 0.7(10%) → 0.5(90%) → 0.
 * - 모션 줄이기(animate=false): 멈춘 상태 한 장.
 */

const STAR_COUNT = 90;
const SNOW_COUNT = 22;
const STAR_COLOR = "#ffe6a7"; // --color-star
const SNOW_COLOR = "#ffffff"; // bg-white(/70은 투명도로 곱한다)
/** 캔버스 해상도 상한 - 기존 CSS 점과 같은 선명도를 위해 3배 화면까지 그대로 맞춘다. */
export const MAX_DPR = 3;

interface Star {
  left: number;
  top: number;
  size: number;
  delay: number;
  duration: number;
}

interface Snowflake {
  left: number;
  size: number;
  delay: number;
  duration: number;
  drift: number;
}

/** 골든 앵글 기반 의사난수 분포 — 서버/클라이언트 렌더 결과가 항상 동일하다. */
function pseudoRandom(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

const STARS: Star[] = Array.from({ length: STAR_COUNT }, (_, i) => ({
  left: pseudoRandom(i * 1.37) * 100,
  top: pseudoRandom(i * 2.71 + 5) * 100,
  size: 1 + pseudoRandom(i * 3.14 + 11) * 1.6,
  delay: pseudoRandom(i * 4.62 + 3) * 6,
  duration: 3 + pseudoRandom(i * 5.19 + 7) * 4,
}));

const SNOWFLAKES: Snowflake[] = Array.from({ length: SNOW_COUNT }, (_, i) => ({
  left: pseudoRandom(i * 6.51 + 2) * 100,
  size: 2 + pseudoRandom(i * 7.23 + 9) * 2,
  delay: pseudoRandom(i * 8.34 + 4) * 12,
  duration: 12 + pseudoRandom(i * 9.45 + 1) * 10,
  drift: (pseudoRandom(i * 10.11 + 6) - 0.5) * 60,
}));

/** CSS ease-in-out(cubic-bezier(0.42, 0, 0.58, 1))과 같은 곡선. */
function easeInOut(x: number) {
  // x(t) = 3(1-t)^2 t·0.42 + 3(1-t) t^2·0.58 + t^3 를 뉴턴법으로 풀고 y(t)를 돌려준다.
  let t = x;
  for (let i = 0; i < 5; i++) {
    const mt = 1 - t;
    const xt = 3 * mt * mt * t * 0.42 + 3 * mt * t * t * 0.58 + t * t * t - x;
    const dx = 3 * mt * mt * 0.42 + 6 * mt * t * (0.58 - 0.42) + 3 * t * t * (1 - 0.58);
    if (Math.abs(xt) < 1e-4 || dx === 0) break;
    t -= xt / dx;
  }
  t = Math.min(1, Math.max(0, t));
  return 3 * (1 - t) * t * t + t * t * t;
}

/** easeInOut을 매 프레임 풀지 않도록 미리 계산해 둔 표(1024칸, 선형 보간 - 오차 1/1000 미만). */
const EASE_STEPS = 1024;
const EASE_TABLE = Float32Array.from({ length: EASE_STEPS + 1 }, (_, i) => easeInOut(i / EASE_STEPS));
function easeInOutFast(x: number) {
  const f = Math.min(1, Math.max(0, x)) * EASE_STEPS;
  const i = Math.floor(f);
  if (i >= EASE_STEPS) return 1;
  return EASE_TABLE[i] + (EASE_TABLE[i + 1] - EASE_TABLE[i]) * (f - i);
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** width·height는 CSS 픽셀(변환 행렬로 dpr이 이미 적용된 상태), elapsed는 시작 후 초. */
export function drawStarField(ctx: Ctx2D, width: number, height: number, elapsed: number, animate: boolean) {
  // 색은 종류별로 한 번만 정하고 투명도는 globalAlpha로 바꾼다(점마다 색 문자열을 만들지 않는다).
  const dot = (cx: number, cy: number, radius: number, alpha: number) => {
    if (alpha <= 0.002 || radius <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  };

  const vh = height / 100;
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = STAR_COLOR;

  for (const star of STARS) {
    let opacity = 1;
    let scale = 1;
    const local = elapsed - star.delay;
    if (animate && local >= 0) {
      const p = (local % star.duration) / star.duration;
      const half = p < 0.5 ? p * 2 : (p - 0.5) * 2;
      const k = easeInOutFast(half);
      const rising = p < 0.5;
      opacity = rising ? 0.25 + 0.75 * k : 1 - 0.75 * k;
      scale = rising ? 0.85 + 0.25 * k : 1.1 - 0.25 * k;
    }
    const x = (star.left / 100) * width + star.size / 2;
    const y = (star.top / 100) * height + star.size / 2;
    dot(x, y, (star.size / 2) * scale, opacity);
  }

  ctx.fillStyle = SNOW_COLOR;

  for (const flake of SNOWFLAKES) {
    const baseX = (flake.left / 100) * width + flake.size / 2;
    const local = elapsed - flake.delay;
    if (!animate || local < 0) {
      // 애니메이션 시작 전(또는 모션 줄이기)에는 CSS처럼 맨 위(top: 0)에 그대로 있다.
      dot(baseX, flake.size / 2, flake.size / 2, 0.7);
      continue;
    }
    const p = (local % flake.duration) / flake.duration;
    const ty = -8 * vh + (116 * vh) * p;
    const tx = flake.drift * p;
    const opacity =
      p < 0.1 ? 0.7 * (p / 0.1) : p < 0.9 ? 0.7 - 0.2 * ((p - 0.1) / 0.8) : 0.5 * (1 - (p - 0.9) / 0.1);
    dot(baseX + tx, ty + flake.size / 2, flake.size / 2, 0.7 * opacity);
  }
}
