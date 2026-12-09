"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { motion, useReducedMotion } from "framer-motion";
import { HERO_BACKGROUND_IMAGE, HERO_IMAGE_FOCAL_POINT } from "@/lib/constants";
import HiddenStar from "@/components/effects/HiddenStar";
import MainStarIntro from "@/components/effects/MainStarIntro";
import { useHasMounted } from "@/lib/useHasMounted";

/**
 * 메인 첫 화면 효과(초). 배경과 메뉴는 즉시 보이고, 제목 묶음만 살짝 위로 올라오며
 * TITLE_REVEAL_DURATION 안에 선명해진다. 그 직후 수집용 다이아가 남아 있으면 한 번 반짝인다.
 * 모션 줄이기 설정에서는 모든 효과 없이 정지 화면으로 보여준다.
 */
const TITLE_REVEAL_DURATION = 0.8;
const SCROLL_HINT_FADE = 0.4;

/** 별 7조각 첫 방문 연출을 이미 본 브라우저인지 - 수집 기록(wony-surprise-stars)과는 별개다. */
const STAR_INTRO_SEEN_KEY = "wony-star-intro-seen";

function readIntroSeen(): boolean {
  try {
    return window.localStorage.getItem(STAR_INTRO_SEEN_KEY) === "true";
  } catch {
    return false;
  }
}

function writeIntroSeen() {
  try {
    window.localStorage.setItem(STAR_INTRO_SEEN_KEY, "true");
  } catch {
    // localStorage를 못 쓰는 환경에서는 이번 페이지에서만 한 번 재생된다.
  }
}

/** skip: 이미 봤거나 모션 줄이기 - 연출 없음. finished: 이번에 재생을 마침. */
type IntroState = "unknown" | "play" | "finished" | "skip";

export default function Hero() {
  const prefersReducedMotion = useReducedMotion() === true;
  const hasMounted = useHasMounted();
  const titleRef = useRef<HTMLHeadingElement>(null);
  // 첫 방문 여부는 localStorage에서만 알 수 있으므로 마운트 직후 한 번만 정한다(렌더 중 조정 패턴).
  // 모션 줄이기에서는 연출 없이 메인을 바로 보여준다.
  const [intro, setIntro] = useState<IntroState>("unknown");
  if (hasMounted && intro === "unknown") {
    setIntro(!prefersReducedMotion && !readIntroSeen() ? "play" : "skip");
  }

  // 재생을 시작하는 순간 기록해, 연출 도중 새로고침해도 다시 재생되지 않게 한다.
  useEffect(() => {
    if (intro === "play" || (intro === "skip" && prefersReducedMotion)) writeIntroSeen();
  }, [intro, prefersReducedMotion]);

  return (
    <section className="relative isolate flex h-svh flex-col items-center justify-center overflow-hidden bg-bg px-6 text-center">
      {intro === "play" && <MainStarIntro anchorRef={titleRef} onDone={() => setIntro("finished")} />}
      {/* 첫 방문 연출 중에는 홈 조각이 날아와 다이아 자리에서 반짝이므로, 다이아 자체의 반짝임은 생략한다. */}
      <HiddenStar
        id="home"
        sparkleDelay={intro === "skip" ? TITLE_REVEAL_DURATION : undefined}
        className="absolute right-5 top-20 sm:right-8 sm:top-24"
      />
      <div className="absolute inset-0 -z-10">
        {HERO_BACKGROUND_IMAGE ? (
          <Image
            src={HERO_BACKGROUND_IMAGE}
            alt=""
            fill
            priority
            style={{ objectPosition: HERO_IMAGE_FOCAL_POINT }}
            className="object-cover"
          />
        ) : (
          <div className="h-full w-full bg-[radial-gradient(ellipse_at_50%_35%,rgba(255,217,226,0.08),transparent_55%),linear-gradient(180deg,#080b16_0%,#111627_60%,#080b16_100%)]" />
        )}
      </div>

      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-bg/35 via-bg/8 to-bg/40" />

      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 14, filter: "blur(8px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ duration: TITLE_REVEAL_DURATION, ease: "easeOut" }}
        className="hero-reveal relative flex flex-col items-center gap-5"
      >
        <h1 ref={titleRef} className="font-display text-6xl tracking-[0.1em] text-text sm:text-8xl md:text-9xl">WONY</h1>
        <p className="font-display text-xs tracking-[0.4em] text-text-soft sm:text-sm">OUR MEMORIES OF 2026</p>
        <p className="font-serif-kr mt-4 text-lg text-text sm:text-xl">올해도 함께해줘서 고마워</p>
      </motion.div>

      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: TITLE_REVEAL_DURATION, duration: SCROLL_HINT_FADE }}
        className="hero-reveal absolute bottom-10 flex flex-col items-center gap-2 text-text-soft"
      >
        <span className="text-[10px] tracking-[0.3em]">SCROLL TO BEGIN</span>
        <motion.span
          animate={prefersReducedMotion ? undefined : { y: [0, 8, 0] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden
          className="text-sm text-star"
        >
          ✦
        </motion.span>
      </motion.div>
    </section>
  );
}
