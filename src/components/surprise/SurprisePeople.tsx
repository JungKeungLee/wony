"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { HIDDEN_PEOPLE_SCENES, hiddenPersonImage, type HiddenPeopleScene, type HiddenPerson } from "@/data/hiddenPeople";
import RevealChars from "./RevealChars";
import { useStarFieldCover } from "@/components/effects/StarField";

/**
 * 히든 페이지 "함께 빛난 사람들" - 열두 달의 별자리(W) 다음, 자동 스크롤 전에 나오는 인물 연출(약 70초).
 * 인트로 → 현재 꾸한성 → 함께였던 꾸한성 → 함께한 콘텐츠별 장면(5~8명씩) → 전원이 흩어진 별처럼 나타났다가
 * 화면을 가로지르는 하나의 은하수로 모이고(완성 장면 약 6초 유지), 은하수가 밝아지며 사라져 편지로 이어진다.
 * 앞의 W 별자리와 겹치지 않도록 마지막은 W가 아닌 은하수 띠다. 특정 인물을 크게 강조하지 않도록 모두 같은 크기로 보여준다.
 * 움직임은 CSS(transform·opacity·stroke-dashoffset)와 framer의 장면 전환만 쓴다 - globals.css의 pp-* 참고.
 * 이미지는 다음 두 장면을 미리 받아 둔다(preloadHiddenPeopleScenes).
 */

type Timing = { intro: number; current: number; former: number; group: number; gather: number; form: number; thanks: number; fade: number };
const NORMAL: Timing = { intro: 3500, current: 6000, former: 7000, group: 4300, gather: 2800, form: 3200, thanks: 6000, fade: 2400 };
const REDUCED: Timing = { intro: 1500, current: 3000, former: 3500, group: 2200, gather: 600, form: 600, thanks: 3000, fade: 500 };

const SCENES = HIDDEN_PEOPLE_SCENES;
/** 콘텐츠 장면은 8명을 넘으면 한 명당 220ms(축소 모션은 110ms)씩 더 머문다 - 얼굴이 다 떠오른 뒤에도 이름을 읽을 시간을 둔다. */
/* 한 줄 최대 인원(PC 7·모바일 4)은 그대로 두고 줄마다 고르게 나눈다 - 8명은 7+1 대신 4+4, 12명은 6+6, 모바일 9명은 3×3 */
function balancedCols(n: number, max: number) {
  return Math.ceil(n / Math.ceil(n / max));
}

function sceneMs(scene: HiddenPeopleScene, t: Timing, reduced: boolean) {
  if (scene.kind === "current") return t.current;
  if (scene.kind === "former") return t.former;
  return t.group + Math.max(0, scene.people.length - 8) * (reduced ? 110 : 220);
}
const N = SCENES.length;
/** 단계: -1 인트로, 0..N-1 장면, N 흩어진 별로 나타남, N+1 은하수로 모임, N+2 은하수 빛·문구(완성 장면 유지), N+3 밝아지며 사라짐, N+4 끝 */
const GATHER = N;
const FORM = N + 1;
const THANKS = N + 2;
const FADE = N + 3;
const DONE = N + 4;

export const ALL_PEOPLE: HiddenPerson[] = SCENES.flatMap((s) => s.people);

/**
 * 은하수 자리(상자 기준 %). 띠 방향으로 여러 줄(가운데 줄이 가장 길고 양 끝으로 갈수록 짧다)에 같은 간격으로 놓고
 * 줄마다 반 칸씩 엇갈려 얼굴이 겹치지 않게 한다. aspect = 상자 가로/세로, angle = 띠 기울기(도, 오른쪽 위로).
 */
function galaxyPositions(count: number, aspect: number, angleDeg: number, weights: number[], length: number, gap: number) {
  const total = weights.reduce((x, y) => x + y, 0);
  const counts = weights.map((w) => Math.floor((count * w) / total));
  for (let k = 0, rest = count - counts.reduce((x, y) => x + y, 0); rest > 0; k++, rest--) counts[(Math.floor(weights.length / 2) + (k % 2 ? -1 : 1) * Math.ceil(k / 2)) % weights.length]++;
  const th = (angleDeg * Math.PI) / 180;
  const dir = [Math.cos(th), -Math.sin(th)];
  const perp = [Math.sin(th), Math.cos(th)];
  const h = 1 / aspect; // 가로를 1로 둔 세로 길이
  const out: Array<[number, number]> = [];
  const mid = (weights.length - 1) / 2;
  counts.forEach((n, lane) => {
    const v = (lane - mid) * gap;
    const len = (length * n) / Math.max(...counts);
    for (let j = 0; j < n; j++) {
      // 줄마다 반 칸 엇갈림 + 겹치지 않는 범위의 작은 흔들림으로 딱딱한 격자 대신 자연스러운 은하수처럼
      const id = out.length;
      const u = (n === 1 ? 0 : -len / 2 + (len * j) / (n - 1)) + (lane % 2 ? gap * 0.25 : 0) + (seeded(id, 10) - 0.5) * gap * 0.16;
      const vj = v + (seeded(id, 11) - 0.5) * gap * 0.22;
      const x = 0.5 + u * dir[0] + vj * perp[0];
      const y = h / 2 + u * dir[1] + vj * perp[1];
      out.push([x * 100, (y / h) * 100]);
    }
  });
  // 같은 장면 사람끼리 몰리지 않게 순서를 섞는다(고정 순서라 매번 같은 모양).
  return out.map((p, i) => ({ p, k: seeded(i, 9) })).sort((m, n) => m.k - n.k).map((m) => m.p);
}
/**
 * 겹침 보정: 은하수 자리를 만든 뒤, 얼굴 지름의 MIN_GAP배보다 가까운 두 얼굴만 서로 반씩 밀어내고 상자 안에 둔다.
 * 인원이 늘어도 얼굴 크기는 그대로 두고 띠 모양을 유지한 채 겹치지 않게 한다(105명 기준 위치 이동 PC 최대 약 5%, 모바일 약 8%).
 * dot = 얼굴 지름(상자 가로 대비, globals.css의 .pp-dot·.sm-star width와 같은 값).
 */
const MIN_GAP = 1.15;
function relaxPositions(points: Array<[number, number]>, aspect: number, dot: number) {
  const h = 1 / aspect;
  const edge = dot * 0.6;
  const min = dot * MIN_GAP;
  const p = points.map(([x, y]) => [x / 100, y / 100 / aspect]);
  for (let iter = 0; iter < 80; iter++) {
    let moved = false;
    for (let i = 0; i < p.length; i++) {
      for (let j = i + 1; j < p.length; j++) {
        const dx = p[j][0] - p[i][0];
        const dy = p[j][1] - p[i][1];
        const d = Math.hypot(dx, dy) || 1e-6;
        if (d >= min) continue;
        const k = (min - d) / 2 / d;
        p[i][0] -= dx * k;
        p[i][1] -= dy * k;
        p[j][0] += dx * k;
        p[j][1] += dy * k;
        moved = true;
      }
    }
    for (const q of p) {
      q[0] = Math.min(1 - edge, Math.max(edge, q[0]));
      q[1] = Math.min(h - edge, Math.max(edge, q[1]));
    }
    if (!moved) break;
  }
  return p.map(([x, y]) => [x * 100, y * aspect * 100] as [number, number]);
}
/** PC: 16:9 상자에 완만한 대각선 5줄 / 모바일: 9:16 상자에 가파른 대각선 7줄 (+ 겹침 보정) */
export const GALAXY_PC = relaxPositions(galaxyPositions(ALL_PEOPLE.length, 16 / 9, 17, [0.6, 0.8, 1, 0.8, 0.6], 1.08, 0.052), 16 / 9, 0.041);
export const GALAXY_MO = relaxPositions(galaxyPositions(ALL_PEOPLE.length, 9 / 16, 58, [0.5, 0.7, 0.85, 1, 0.85, 0.7, 0.5], 1.62, 0.095), 9 / 16, 0.084);

function seeded(i: number, n: number) {
  const v = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453;
  return v - Math.floor(v);
}
/** 흩어진 별로 나타날 때 각자가 있던 자리(은하수 자리 기준 화면 단위 오프셋) */
const SCATTER = ALL_PEOPLE.map((_, i) => ({ dx: (seeded(i, 1) - 0.5) * 80, dy: (seeded(i, 2) - 0.5) * 64, delay: seeded(i, 3) * 0.9 }));
/** 배경 별(먼 별·가까운 별 두 겹) */
const STARS = Array.from({ length: 90 }, (_, i) => ({
  x: seeded(i, 4) * 100,
  y: seeded(i, 5) * 100,
  size: 0.6 + seeded(i, 6) * (i % 6 === 0 ? 2.2 : 1.1),
  alpha: i % 6 === 0 ? 0.8 : 0.4,
  delay: seeded(i, 7) * 6,
  dur: 3 + seeded(i, 8) * 5,
}));

const preloaded = new Set<string>();
/** 해당 장면들의 인물 이미지를 미리 받아 둔다(이미 받은 것은 건너뜀). */
export function preloadHiddenPeopleScenes(indexes: number[]) {
  if (typeof window === "undefined") return;
  for (const i of indexes) {
    for (const p of SCENES[i]?.people ?? []) {
      if (!p.image || preloaded.has(p.image)) continue;
      preloaded.add(p.image);
      const img = new window.Image();
      img.decoding = "async";
      img.src = hiddenPersonImage(p.image);
      // 마지막 은하수에서 전원이 한꺼번에 뜰 때 빈 원이 보이지 않도록 미리 디코딩
      img.decode?.().catch(() => {});
    }
  }
}

interface SurprisePeopleProps {
  onComplete: () => void;
}

export default function SurprisePeople({ onComplete }: SurprisePeopleProps) {
  const reduced = useReducedMotion() ?? false;
  const t = reduced ? REDUCED : NORMAL;
  const [step, setStep] = useState(-1);
  // 화면을 덮고 있는 동안(사라지기 전까지)은 뒤의 배경 별 캔버스를 멈춘다.
  useStarFieldCover(step < FADE);

  useEffect(() => {
    if (step >= DONE) return;
    const scene = step >= 0 && step < N ? SCENES[step] : null;
    const wait =
      step === -1 ? t.intro
      : scene ? sceneMs(scene, t, reduced)
      : step === GATHER ? t.gather
      : step === FORM ? t.form
      : step === THANKS ? t.thanks
      : t.fade;
    const id = window.setTimeout(() => setStep((s) => s + 1), wait);
    return () => window.clearTimeout(id);
  }, [step, t, reduced]);

  // 다음 두 장면 이미지를 미리 받아 둔다. 마지막 모임 장면 전에는 전원 이미지를 받아 둔다.
  useEffect(() => {
    if (step < N) preloadHiddenPeopleScenes([step + 1, step + 2]);
    if (step >= N - 3) preloadHiddenPeopleScenes(SCENES.map((_, i) => i));
  }, [step]);

  useEffect(() => {
    if (step === DONE) onComplete();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  if (step >= DONE) return null;

  const scene = step >= 0 && step < N ? SCENES[step] : null;
  const finale = step >= GATHER;

  return (
    <div
      className="pp-root fixed inset-0 z-[65] overflow-hidden bg-[#04050b] text-center"
      style={{ opacity: step === FADE ? 0 : 1, transition: `opacity ${t.fade}ms ease-in-out` }}
    >
      {/* 밤하늘 - 장면이 넘어갈 때마다 배경이 조금씩 옆으로 흘러 카메라가 이동하는 느낌을 준다. */}
      <div
        aria-hidden
        className="pp-sky"
        style={{ transform: `translate3d(${-Math.max(step, 0) * 1.1}%, ${Math.max(step, 0) * 0.25}%, 0)` }}
      >
        <div className="mc-milkyway" />
        {/* 별 밝기는 묶음의 opacity로(반짝임 키프레임을 합성 스레드에서 돌리기 위해) */}
        {[0.8, 0.4].map((alpha) => (
          <div key={alpha} className="absolute inset-0" style={{ opacity: alpha }}>
            {STARS.filter((s) => s.alpha === alpha).map((s, i) => (
              <span
                key={i}
                className="mc-dust"
                style={
                  {
                    left: `${s.x}%`,
                    top: `${s.y}%`,
                    width: s.size,
                    height: s.size,
                    animationDelay: `${s.delay}s`,
                    animationDuration: `${s.dur}s`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        ))}
      </div>
      <div aria-hidden className={`pp-glow ${finale ? "is-gold" : ""}`} />
      <div aria-hidden className="mc-vignette" />

      <div className="relative flex h-full w-full flex-col items-center justify-center px-4">
        <AnimatePresence mode="wait">
          {step === -1 && (
            <motion.div
              key="intro"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, filter: "blur(6px)", transition: { duration: 0.6 } }}
              transition={{ duration: reduced ? 0.2 : 1.2 }}
              className="flex flex-col items-center gap-3"
            >
              <span className="font-display text-[10px] tracking-[0.5em] text-star/80 sm:text-xs">WITH US IN 2026</span>
              <p className="caption-legible break-keep font-serif-kr text-xl text-text sm:text-3xl">
                <RevealChars text="그리고, 함께 빛난 사람들" delayMs={reduced ? 0 : 300} stepMs={70} durationMs={800} />
              </p>
            </motion.div>
          )}

          {scene && (
            <motion.div
              key={`scene-${step}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, filter: "blur(8px)", transition: { duration: reduced ? 0.15 : 0.55 } }}
              transition={{ duration: reduced ? 0.15 : 0.5 }}
              className={`pp-cam ${step % 2 ? "pp-cam-r" : "pp-cam-l"} flex w-full flex-col items-center gap-6 sm:gap-9`}
              style={{ animationDuration: `${sceneMs(scene, t, reduced) + 800}ms` }}
            >
              <div className="flex flex-col items-center gap-2">
                <span className="font-display text-[10px] tracking-[0.45em] text-star/80 sm:text-xs">{scene.title}</span>
                <p className="caption-legible break-keep font-serif-kr text-sm tracking-[0.06em] text-text-soft sm:text-base">
                  {scene.subtitle}
                </p>
              </div>
              <ul
                className="pp-row"
                style={{ "--pp-cols": balancedCols(scene.people.length, 7), "--pp-cols-mo": balancedCols(scene.people.length, 4) } as CSSProperties}
              >
                {scene.people.map((p, i) => (
                  <li
                    key={p.name}
                    className="pp-card"
                    style={{ animationDelay: `${reduced ? 0 : 150 + i * (scene.people.length > 9 ? 110 : 170)}ms` }}
                  >
                    <PersonFace person={p} />
                    <span className="pp-name">{p.name}</span>
                  </li>
                ))}
              </ul>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 마지막: 흩어진 별처럼 나타났다가 하나의 은하수로 모이고, 밝아지며 사라진다 */}
        {finale && (
          <div className="relative flex flex-col items-center">
            <div className={`pp-gbox relative ${step >= FADE ? "is-leaving" : ""}`}>
              <div aria-hidden className={`pp-gband ${step >= FORM ? "is-on" : ""} ${step >= THANKS ? "is-bright" : ""}`} />
              {ALL_PEOPLE.map((p, i) => {
                const [x, y] = GALAXY_PC[i];
                const [mx, my] = GALAXY_MO[i];
                const s = SCATTER[i];
                return (
                  <span
                    key={p.name}
                    className={`pp-dot ${step >= FORM ? "is-formed" : ""}`}
                    style={
                      {
                        "--gx": `${x}%`,
                        "--gy": `${y}%`,
                        "--mx": `${mx}%`,
                        "--my": `${my}%`,
                        "--dx": `${s.dx}vw`,
                        "--dy": `${s.dy}vh`,
                        transitionDelay: reduced ? "0s" : `${s.delay * 0.6}s`,
                        animationDelay: reduced ? "0s" : `${s.delay}s`,
                      } as CSSProperties
                    }
                  >
                    <PersonFace person={p} small />
                  </span>
                );
              })}
            </div>
            <div className="mt-4 flex h-[5.5rem] flex-col items-center justify-start sm:mt-6">
              {step >= THANKS && (
                <motion.p
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reduced ? 0.2 : 1, ease: "easeOut" }}
                  className="caption-legible flex flex-col items-center gap-1 break-keep font-serif-kr text-base text-text sm:gap-2 sm:text-xl"
                >
                  <RevealChars text="함께 빛나 준 수많은 이름이 모여" delayMs={reduced ? 0 : 400} stepMs={55} durationMs={700} />
                  <RevealChars text="워니의 2026년이라는 은하수가 되었습니다." delayMs={reduced ? 0 : 1700} stepMs={55} durationMs={700} />
                </motion.p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** 인물 얼굴 - 이미지가 없으면 같은 크기의 별빛 원으로(이름은 바깥에서 함께 보여준다). */
export function PersonFace({ person, small = false, lazy = false }: { person: HiddenPerson; small?: boolean; lazy?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!person.image || failed) {
    return (
      <span className={`pp-face pp-face-star ${small ? "is-small" : ""}`} aria-hidden>
        <span>✦</span>
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 미리 최적화한 정적 WebP(256px)
    <img
      src={hiddenPersonImage(person.image)}
      alt=""
      decoding="async"
      loading={lazy ? "lazy" : undefined}
      draggable={false}
      onError={() => setFailed(true)}
      className={`pp-face ${small ? "is-small" : ""}`}
    />
  );
}
