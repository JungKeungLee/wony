"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { HERO_BACKGROUND_IMAGE, HERO_IMAGE_FOCAL_POINT } from "@/lib/constants";
import HiddenStar from "@/components/effects/HiddenStar";
import MainStarIntro from "@/components/effects/MainStarIntro";
import IntroVideo, { fetchIntroVideoId, type IntroVideoResult } from "@/components/hero/IntroVideo";
import { useHasMounted } from "@/lib/useHasMounted";
import {
  INTRO_VIDEO_SEEN_KEY,
  STAR_INTRO_SEEN_KEY,
  clearIntroPending,
  clearLaunchReveal,
  peekLaunchReveal,
} from "@/lib/introEntry";

/**
 * 메인 첫 화면 효과(초, 12/29 약 25% 느리게: 0.8/0.4 → 1.0/0.5). 배경과 메뉴는 즉시 보이고, 제목 묶음만 살짝 위로 올라오며
 * TITLE_REVEAL_DURATION 안에 선명해진다. 그 직후 수집용 다이아가 남아 있으면 한 번 반짝인다.
 * 모션 줄이기 설정에서는 모든 효과 없이 정지 화면으로 보여준다.
 */
const TITLE_REVEAL_DURATION = 1.0;
const SCROLL_HINT_FADE = 0.5;

/** 별 7조각 첫 방문 연출(STAR_INTRO_SEEN_KEY)을 이미 본 브라우저인지 - 수집 기록(wony-surprise-stars)과는 별개다. */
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

/** 첫 진입 인트로 영상(INTRO_VIDEO_SEEN_KEY, 시상식 → 수상 → 귀가 → 휴대폰 → 하이라이트)을 이미 본 브라우저인지 - 별 인트로 기록과 별개다. */
function readVideoSeen(): boolean {
  try {
    return window.localStorage.getItem(INTRO_VIDEO_SEEN_KEY) === "true";
  } catch {
    return false;
  }
}

function writeVideoSeen() {
  try {
    window.localStorage.setItem(INTRO_VIDEO_SEEN_KEY, "true");
  } catch {
    // localStorage를 못 쓰는 환경에서는 이번 페이지에서만 한 번 재생된다.
  }
}

/** skip: 이미 봤거나 모션 줄이기 - 연출 없음. finished: 이번에 재생을 마침. */
type IntroState = "unknown" | "play" | "finished" | "skip";
/** 인트로 영상: first(첫 진입 자동), replay([인트로 다시 보기]), none(영상 없음 - 보통 화면). */
type VideoState = "unknown" | "first" | "replay" | "none";

export default function Hero() {
  const prefersReducedMotion = useReducedMotion() === true;
  const hasMounted = useHasMounted();
  const titleRef = useRef<HTMLHeadingElement>(null);
  // 첫 방문 여부는 localStorage에서만 알 수 있으므로 마운트 직후 한 번만 정한다(렌더 중 조정 패턴).
  // 순서: 인트로 영상(처음 한 번) → 별 인트로(MainStarIntro) → 메인. 모션 줄이기에서는 별 인트로 없이 메인을 바로 보여준다.
  const [video, setVideo] = useState<VideoState>("unknown");
  // 공개 예고 화면의 정각 연출을 거쳐 왔으면 별빛 전환을 다시 하지 않고 바로 영상을 시작한다.
  const [fromLaunch, setFromLaunch] = useState(false);
  if (hasMounted && video === "unknown") {
    setVideo(readVideoSeen() ? "none" : "first");
    setFromLaunch(peekLaunchReveal());
  }
  const [intro, setIntro] = useState<IntroState>("unknown");
  if (hasMounted && video === "none" && intro === "unknown") {
    setIntro(!prefersReducedMotion && !readIntroSeen() ? "play" : "skip");
  }
  // 다시 보기 버튼은 영상이 있을 때만 보인다(ID를 받을 수 없는 공개 전 일반 방문자·설정 없음에는 숨김).
  const [hasVideo, setHasVideo] = useState(false);
  useEffect(() => {
    if (!hasMounted) return;
    let alive = true;
    void fetchIntroVideoId().then((id) => {
      if (alive) setHasVideo(Boolean(id));
    });
    return () => {
      alive = false;
    };
  }, [hasMounted]);

  function handleVideoFinish(result: IntroVideoResult) {
    const wasFirst = video === "first";
    setVideo("none");
    if (!wasFirst) return; // 다시 보기 - 메인으로 그대로 돌아온다.
    if (result === "failed") return; // 영상 없이 기존 첫 방문 규칙(intro === "unknown" → 위에서 결정)
    // 영상을 보거나 건너뛰었으면 이어서 별 인트로 - 영상 마지막 검은 화면이 별 인트로의 검은 화면으로 이어진다.
    setIntro(prefersReducedMotion ? "skip" : "play");
  }

  // 첫 방문 덮개(그리기 전 스크립트가 씌움)는 인트로 화면이 뜬 직후, 또는 띄울 필요가 없다고 정한 직후 걷는다.
  // 같은 커밋에서 인트로 화면이 먼저 그려지므로 그 사이 메인이 비치지 않는다.
  useEffect(() => {
    if (video === "unknown" || (video === "none" && intro === "unknown")) return;
    clearIntroPending();
    clearLaunchReveal();
  }, [video, intro]);

  // 재생을 시작하는 순간 기록해, 연출 도중 새로고침해도 다시 재생되지 않게 한다.
  useEffect(() => {
    if (intro === "play" || (intro === "skip" && prefersReducedMotion)) writeIntroSeen();
  }, [intro, prefersReducedMotion]);

  return (
    <section className="relative isolate flex h-svh flex-col items-center justify-center overflow-hidden px-6 text-center">
      {intro === "play" && <MainStarIntro onDone={() => setIntro("finished")} />}
      <AnimatePresence>
        {(video === "first" || video === "replay") && (
          <IntroVideo
            key={video}
            opening={video === "replay" ? "replay" : fromLaunch ? "launch" : "first"}
            onFinish={handleVideoFinish}
            onStart={video === "first" ? writeVideoSeen : undefined}
          />
        )}
      </AnimatePresence>
      {/* 첫 방문 연출 중에는 홈 조각이 날아와 다이아 자리에서 반짝이므로, 다이아 자체의 반짝임은 생략한다. */}
      <HiddenStar
        id="home"
        sparkleDelay={intro === "skip" ? TITLE_REVEAL_DURATION : undefined}
        className="absolute right-5 top-20 sm:right-8 sm:top-24"
      />
      {/* 배경 사진과 마감 레이어를 한 묶음으로 두고 아래쪽을 마스크로 서서히 지운다 - 사진이 다음 장의
          별빛 배경으로 경계선 없이 이어진다. 마감은 가장자리 비네팅과 아주 옅은 필름 그레인(정지 이미지). */}
      <div className="absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,#000_0%,#000_76%,transparent_100%)]">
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
        <div className="absolute inset-0 bg-gradient-to-b from-bg/35 via-bg/8 to-bg/40" />
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_75%_70%_at_50%_45%,transparent_55%,rgba(4,5,12,0.5)_100%)]" />
        <div aria-hidden className="absolute inset-0 bg-[url('/textures/film-grain.png')] bg-[length:160px_160px] opacity-60" />
      </div>

      <div className="relative flex flex-col items-center gap-5">
        {/* 별은 제목 묶음(흐림 필터로 등장) 바깥에 둔다 - 안에 두면 필터 영역 전체를 다시 그리느라 첫 화면에서 한 번 크게 멈칫한다. */}
        <CenterStar show={intro === "skip" || intro === "finished"} delay={intro === "skip" ? TITLE_REVEAL_DURATION : 0.35} reducedMotion={prefersReducedMotion} />
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 14, filter: "blur(8px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{ duration: TITLE_REVEAL_DURATION, ease: "easeOut" }}
          className="hero-reveal relative flex flex-col items-center gap-5"
        >
          {/* 마지막 글자 뒤 자간만큼 안쪽으로 당겨 가운데를 맞추고, 밝은 하늘 위에서도 또렷하게 옅은 그림자를 둔다.
              (자간이 모이는 등장 효과는 매 프레임 레이아웃을 다시 계산해 모바일 첫 화면 비용이 커서 넣지 않았다.) */}
          <h1
            ref={titleRef}
            className="font-display -mr-[0.1em] text-6xl tracking-[0.1em] text-text [text-shadow:0_2px_24px_rgba(4,5,12,0.45)] sm:text-8xl md:text-9xl"
          >
            WONY
          </h1>
          <p className="flex items-center gap-3 font-display text-xs text-text-soft sm:gap-4 sm:text-sm">
            <span aria-hidden className="h-px w-7 bg-gradient-to-r from-transparent to-star/45 sm:w-12" />
            <span className="-mr-[0.4em] tracking-[0.4em]">OUR MEMORIES OF 2026</span>
            <span aria-hidden className="h-px w-7 bg-gradient-to-l from-transparent to-star/45 sm:w-12" />
          </p>
          <p className="font-serif-kr mt-4 text-lg tracking-[0.02em] text-text [text-shadow:0_0_18px_rgba(255,214,160,0.22),0_1px_8px_rgba(4,5,12,0.5)] sm:text-xl">
            올해도 함께해줘서 고마워
          </p>
        </motion.div>
      </div>

      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: TITLE_REVEAL_DURATION, duration: SCROLL_HINT_FADE }}
        className="hero-reveal absolute bottom-10 flex flex-col items-center gap-2 text-text-soft"
      >
        <span className="text-[10px] tracking-[0.3em]">SCROLL TO BEGIN</span>
        {/* 위아래로 살짝 떠다니는 ✦ - CSS 애니메이션(합성 단계에서 처리)이라 매 프레임 스크립트를 돌리지 않는다. */}
        <span aria-hidden className={`text-sm text-star ${prefersReducedMotion ? "" : "hero-hint-bob"}`}>
          ✦
        </span>
      </motion.div>

      {hasVideo && video === "none" && intro !== "play" && (
        <motion.button
          type="button"
          onClick={() => setVideo("replay")}
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: TITLE_REVEAL_DURATION, duration: SCROLL_HINT_FADE }}
          className="absolute bottom-10 right-5 text-[10px] tracking-[0.3em] text-text-soft transition-colors hover:text-star sm:right-8"
        >
          ▶ INTRO
        </motion.button>
      )}
    </section>
  );
}

/**
 * 제목 위의 작은 네 갈래 별 - 첫 방문 별 인트로가 끝나면(또는 이미 봤다면 제목이 선명해진 직후) 한 번 밝아진 뒤
 * 그대로 머문다. 수집용 별(7조각)과 헷갈리지 않게 사이트 곳곳의 ✦ 모양을 쓰고, 상시 반짝임은 두지 않는다.
 */
function CenterStar({ show, delay, reducedMotion }: { show: boolean; delay: number; reducedMotion: boolean }) {
  return (
    <span aria-hidden className="relative -mb-1 block h-7 w-7 sm:h-8 sm:w-8">
      {show && (
        // 한 번만 밝아지며 커졌다가 제자리에 머문다.
        <motion.span
          initial={reducedMotion ? false : { opacity: 0, scale: 0.5, rotate: -20 }}
          animate={{ opacity: 1, scale: [0.5, 1.12, 1], rotate: 0 }}
          transition={{ duration: 1.5, delay, ease: [0.22, 1, 0.36, 1], times: [0, 0.55, 1] }}
          className="absolute inset-0"
        >
          {/* 별만 그린다 - 둘레에 넓은 빛무리를 따로 두면 첫 화면을 그릴 때 한 번 크게 멈칫해서(측정), 빛은 별 안쪽 그라데이션으로만 낸다. */}
          <svg viewBox="0 0 32 32" className="absolute inset-0 h-full w-full">
            <defs>
              <radialGradient id="hero-center-star" cx="16" cy="16" r="16" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#fffaf0" />
                <stop offset="0.5" stopColor="#ffe6a7" />
                <stop offset="1" stopColor="#e9c27a" />
              </radialGradient>
            </defs>
            <path d="M16 0 C17 10 22 15 32 16 C22 17 17 22 16 32 C15 22 10 17 0 16 C10 15 15 10 16 0 Z" fill="url(#hero-center-star)" />
          </svg>
        </motion.span>
      )}
    </span>
  );
}
