"use client";

import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useMusic } from "@/context/MusicContext";
import IntroVideo, { type IntroVideoHandle } from "./IntroVideo";

interface IntroExperienceProps {
  /** 인트로 영상이 끝나거나 건너뛰었을 때 호출한다 - IntroGate가 메인(HomeExperience)을 보여준다. */
  onComplete: () => void;
}

type Stage = "ready" | "video";

/**
 * 사이트 첫 진입 오프닝: '인트로 재생' 버튼 → 인트로 영상(소리 포함) → 메인 화면.
 * - 영상은 '인트로 재생'을 누를 때 처음 불러온다(그 전에는 내려받지 않음).
 * - 영상이 끝나거나, '건너뛰기'를 누르거나, 불러오기/재생에 실패하면 곧바로 메인으로 간다.
 * - 영상 소리가 배경음악과 겹치지 않도록, 인트로 화면 안의 클릭/터치/키 입력은 배경음악
 *   자동재생(MusicContext의 첫 상호작용 재시도)으로 전달하지 않고, 이미 켜져 있던 배경음악은
 *   영상이 도는 동안 잠시 멈췄다가 메인으로 넘어갈 때 되돌린다.
 *
 * 기존 스마트폰 단계(PhoneIntro)와 프렐류드 문구(IntroPrelude)는 이 흐름에서 쓰지 않는다
 * (파일은 남겨둔다).
 */
export default function IntroExperience({ onComplete }: IntroExperienceProps) {
  const [stage, setStage] = useState<Stage>("ready");
  const videoRef = useRef<IntroVideoHandle>(null);
  const completedRef = useRef(false);
  const { pauseForOverlay, resumeForOverlay, ensurePlayback } = useMusic();

  // 오프닝이 떠 있는 동안은 스크롤을 막는다.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  function complete() {
    if (completedRef.current) return;
    completedRef.current = true;
    // 영상 때문에 멈췄던 배경음악을 되돌리고, 아직 한 번도 안 켜졌다면 지금 켠다
    // (사용자가 MUSIC OFF를 골랐다면 MusicContext가 알아서 켜지 않는다).
    resumeForOverlay();
    ensurePlayback();
    onComplete();
  }

  function handlePlay() {
    pauseForOverlay();
    // 소리 재생이 허용되도록 클릭 처리 안에서 곧바로 영상을 불러와 재생한다.
    videoRef.current?.start();
    setStage("video");
  }

  // 인트로 화면 안의 입력이 window까지 올라가 배경음악 자동재생을 깨우지 않게 한다.
  const stopToWindow = (e: SyntheticEvent) => e.stopPropagation();

  return (
    <div
      className="fixed inset-0 z-[85] overflow-hidden bg-bg"
      onClick={stopToWindow}
      onTouchStart={stopToWindow}
      onKeyDown={stopToWindow}
    >
      {/* 영상 요소는 처음부터 있되 보이지 않고 아무것도 내려받지 않는다(src 없음). */}
      <IntroVideo ref={videoRef} active={stage === "video"} onFinished={complete} />

      <AnimatePresence>
        {stage === "ready" && (
          <motion.div
            key="ready"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.8, ease: "easeOut" } }}
            exit={{ opacity: 0, transition: { duration: 0.3 } }}
            className="absolute inset-0 flex flex-col items-center justify-center gap-8 px-6 text-center"
          >
            <span className="font-display text-xs tracking-[0.4em] text-star">WONY 2026</span>
            <button
              type="button"
              onClick={handlePlay}
              className="border border-white/30 bg-black/40 px-8 py-3 text-sm tracking-[0.2em] text-text transition-colors hover:border-star hover:text-star"
            >
              [ 인트로 재생 ]
            </button>
            <p className="break-keep text-xs text-text-soft/70">소리와 함께 재생돼요</p>
            <button
              type="button"
              onClick={complete}
              className="absolute right-4 top-4 text-[11px] tracking-[0.25em] text-text-soft/70 transition-colors hover:text-text sm:right-6 sm:top-6"
            >
              건너뛰기
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
