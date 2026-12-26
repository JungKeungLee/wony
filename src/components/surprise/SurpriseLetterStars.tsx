"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useInView, useReducedMotion } from "framer-motion";
import { fetchApprovedLetterCount } from "@/lib/letters";

/**
 * 편지가 별이 되는 연출 - "See you in 2027" 바로 앞.
 *
 * - 공개(승인)된 편지 수를 그때그때 세어 편지 한 통당 별 하나를 만든다(숫자를 코드에 박지 않는다).
 *   PC·모바일 모두 같은 개수다. 수를 못 받아오거나 0통이면 이 구간은 통째로 건너뛴다.
 * - 섹션이 화면에 고정(sticky)되는 순간부터 별이 하나씩 켜지고, 모두 켜지면 가운데 문구가 떠오른다.
 *   자동 스크롤은 그대로 흐르며, 고정 구간 길이(약 1화면, 자동 스크롤로 약 20초)가 연출 시간을 벌어 준다.
 * - 파티클 엔진 없이 CSS 애니메이션(opacity/transform)만 쓴다. 각 별은 --d(켜지는 시각)만 다르다.
 */

/** 모든 별이 켜지는 데 걸리는 시간 - 편지 수에 비례하되 너무 짧거나 길지 않게. */
function lightingSeconds(n: number) {
  return Math.min(9, Math.max(4.5, n * 0.24));
}

interface StarSpec {
  x: number;
  y: number;
  size: number;
  bright: boolean;
  delay: number;
  twinkle: number;
}

/** 같은 개수면 언제나 같은 하늘이 나오도록 고정 시드 난수. */
function seeded(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function layoutStars(n: number): StarSpec[] {
  const rand = seeded(20261231 + n);
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    let best: { x: number; y: number } | null = null;
    let bestDist = -1;
    // 가운데 문구 자리는 비우고, 이미 놓인 별과 가장 멀리 떨어진 후보를 고른다(고르게 흩어진 밤하늘).
    for (let k = 0; k < 24; k++) {
      const x = 4 + rand() * 92;
      const y = 6 + rand() * 84;
      const ex = (x - 50) / 30;
      const ey = (y - 50) / 17;
      if (ex * ex + ey * ey < 1) continue;
      let d = Infinity;
      for (const p of points) d = Math.min(d, (p.x - x) ** 2 + ((p.y - y) * 1.6) ** 2);
      if (d > bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }
    points.push(best ?? { x: rand() < 0.5 ? 10 : 90, y: 10 + rand() * 80 });
  }
  // 켜지는 순서는 위치와 무관하게 섞는다. 처음엔 천천히, 갈수록 촘촘하게.
  const order = points.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const total = lightingSeconds(n);
  const specs: StarSpec[] = new Array(n);
  order.forEach((idx, k) => {
    const bright = rand() < 0.18;
    specs[idx] = {
      ...points[idx],
      size: bright ? 5 + rand() * 1.6 : 3 + rand() * 1.3,
      bright,
      delay: n <= 1 ? 0 : total * Math.pow(k / (n - 1), 0.78),
      twinkle: 3.2 + rand() * 3.6,
    };
  });
  return specs;
}

export default function SurpriseLetterStars() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchApprovedLetterCount()
      .then((n) => !cancelled && setCount(n))
      .catch(() => !cancelled && setCount(0));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!count) return null;
  return <LetterSky count={count} />;
}

function LetterSky({ count }: { count: number }) {
  const prefersReducedMotion = useReducedMotion();
  const stars = useMemo(() => layoutStars(count), [count]);
  const pinRef = useRef<HTMLDivElement>(null);
  // 고정 화면이 거의 다 보일 때(= 화면에 붙었을 때) 시작
  const pinned = useInView(pinRef, { amount: 0.92, once: true });
  const [messageShown, setMessageShown] = useState(false);

  useEffect(() => {
    if (!pinned) return;
    const wait = prefersReducedMotion ? 300 : (lightingSeconds(count) + 1.4) * 1000;
    const id = window.setTimeout(() => setMessageShown(true), wait);
    return () => window.clearTimeout(id);
  }, [pinned, count, prefersReducedMotion]);

  return (
    <section aria-label={`편지 ${count}통이 별이 되었습니다`} className="relative h-[200svh]">
      <div ref={pinRef} className="sticky top-0 h-svh overflow-hidden">
        {/* 아주 옅은 밤하늘 빛 - 위아래는 페이지 배경으로 자연스럽게 녹는다 */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 70% 55% at 50% 50%, rgba(40,52,110,0.22), transparent 70%)," +
              "linear-gradient(to bottom, transparent, rgba(8,10,24,0.35) 30%, rgba(8,10,24,0.35) 70%, transparent)",
          }}
        />

        <div aria-hidden className={`letter-star-field absolute inset-0 ${pinned ? "is-lit" : ""}`}>
          {stars.map((s, i) => (
            <span
              key={i}
              className="letter-star absolute"
              style={
                {
                  left: `${s.x}%`,
                  top: `${s.y}%`,
                  width: s.size,
                  height: s.size,
                  marginLeft: -s.size / 2,
                  marginTop: -s.size / 2,
                  "--d": `${s.delay.toFixed(2)}s`,
                  "--tw": `${s.twinkle.toFixed(1)}s`,
                } as React.CSSProperties
              }
            >
              <span
                className="letter-star-halo absolute rounded-full"
                style={{ inset: s.bright ? -s.size * 4 : -s.size * 3 }}
              />
              <span className="absolute inset-0 rounded-full bg-[#fff6dc] shadow-[0_0_8px_2px_rgba(255,226,160,0.85),0_0_18px_4px_rgba(255,206,130,0.35)]" />
            </span>
          ))}
        </div>

        <div className="relative z-10 flex h-full flex-col items-center justify-center px-6 text-center">
          <div className={`letter-star-message flex flex-col items-center gap-5 ${messageShown ? "is-shown" : ""}`}>
            <span aria-hidden className="text-star/70">✦</span>
            <p className="break-keep font-serif-kr text-lg leading-[2] text-text sm:text-2xl sm:leading-[2.1] lg:text-[1.75rem]">
              우리가 보낸 마음 하나하나가
              <br />
              워니의 밤하늘을 밝히는 별이 되었습니다.
            </p>
            <span className="font-display text-[11px] tracking-[0.4em] text-text-soft/70 sm:text-xs">
              {count} LETTERS · {count} STARS
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
