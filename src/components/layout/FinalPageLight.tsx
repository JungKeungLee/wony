"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useSitePathname } from "@/lib/useSitePathname";

/**
 * [ THE FINAL PAGE ] 빛 이어받기 - 누른 자리에서 별 완성 때와 같은 금빛이 번져 화면을 채우고(EXPAND_S),
 * 그 빛 속에서 /surprise로 이동한 뒤, 빛이 천천히 걷히며 오프닝의 어두운 화면이 드러난다(RELEASE_S).
 * 이동 경로·조건은 기존 링크와 같다(누른 사람만, 같은 /surprise). Footer가 레이아웃에 계속 붙어 있어
 * 페이지가 바뀌어도 이 빛은 이어진다. 부모의 transform 영향을 받지 않게 body에 그린다.
 */
const EXPAND_S = 0.9;
const RELEASE_DELAY_MS = 250;
const RELEASE_S = 1.6;
/** 이동이 늦어져도 이 시간 뒤에는 빛을 걷는다(화면이 금빛으로 멈춰 있지 않게). */
const RELEASE_FALLBACK_MS = 5000;

export interface LightOrigin {
  x: number;
  y: number;
}

type Phase = "expand" | "wait" | "release";

export default function FinalPageLight({ origin, href, onFinished }: { origin: LightOrigin; href: string; onFinished: () => void }) {
  const router = useRouter();
  const pathname = useSitePathname();
  const [phase, setPhase] = useState<Phase>("expand");
  const startPathRef = useRef(pathname);

  const vw = typeof window === "undefined" ? 0 : window.innerWidth;
  const vh = typeof window === "undefined" ? 0 : window.innerHeight;
  // 누른 자리에서 화면의 가장 먼 모서리까지 덮는 크기.
  const radius = Math.hypot(Math.max(origin.x, vw - origin.x), Math.max(origin.y, vh - origin.y)) * 1.15;

  // 빛이 화면을 다 덮으면 이동한다.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPhase("wait");
      router.push(href);
    }, EXPAND_S * 1000);
    const fallback = window.setTimeout(() => setPhase("release"), RELEASE_FALLBACK_MS);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(fallback);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 새 페이지(오프닝)가 그려진 뒤 빛을 걷는다.
  useEffect(() => {
    if (phase !== "wait" || pathname === startPathRef.current) return;
    const timer = window.setTimeout(() => setPhase("release"), RELEASE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [phase, pathname]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <motion.div
      aria-hidden
      className="pointer-events-auto fixed inset-0 z-[99] overflow-hidden"
      initial={{ opacity: 1 }}
      animate={{ opacity: phase === "release" ? 0 : 1 }}
      transition={{ duration: phase === "release" ? RELEASE_S : 0, ease: [0.4, 0, 0.2, 1] }}
      onAnimationComplete={() => {
        if (phase === "release") onFinished();
      }}
    >
      <motion.div
        className="absolute rounded-full"
        style={{
          left: origin.x - radius,
          top: origin.y - radius,
          width: radius * 2,
          height: radius * 2,
          // 별 완성 연출(StarUnlockCelebration)의 금빛과 같은 색.
          background:
            "radial-gradient(circle, rgba(255,250,232,1) 0%, rgba(255,240,190,0.98) 22%, rgba(255,214,120,0.95) 52%, rgba(236,182,96,0.92) 80%, rgba(214,158,80,0.9) 100%)",
        }}
        initial={{ scale: 0.02 }}
        animate={{ scale: phase === "release" ? 1.12 : 1 }}
        transition={
          phase === "release"
            ? { duration: RELEASE_S, ease: "easeOut" }
            : { duration: EXPAND_S, ease: [0.65, 0, 0.35, 1] }
        }
      />
    </motion.div>,
    document.body
  );
}
