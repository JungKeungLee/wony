"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import SurpriseOpening from "./SurpriseOpening";
import SurpriseIntro from "./SurpriseIntro";
import SurpriseConstellation, { ConstellationPrewarm } from "./SurpriseConstellation";
import SurprisePeople, { preloadHiddenPeopleScenes } from "./SurprisePeople";
import SurpriseMessage from "./SurpriseMessage";
import SurpriseMemories from "./SurpriseMemories";
import SurpriseMessageStars from "./SurpriseMessageStars";
import SurpriseCredits from "./SurpriseCredits";
import SurpriseStarMap from "./SurpriseStarMap";
import SurpriseFinal from "./SurpriseFinal";
import SurpriseEndingVideo from "./SurpriseEndingVideo";
import { useAutoScroll } from "./useAutoScroll";
import { useMusic } from "@/context/MusicContext";
import { readStageMode } from "@/lib/stageMode";
import { TIMELINE_DATA } from "@/data/timeline";
import { HIDDEN_PEOPLE_SCENES } from "@/data/hiddenPeople";

/** 별자리·인물 연출 자막 글자(첫 재생 전에 글꼴 글자 범위 파일을 미리 받는 데만 쓴다). */
const CAPTION_TEXT = [
  ...TIMELINE_DATA.map((m) => m.quote),
  "열두 달의 기억이 모여 하나의 이름이 되었습니다. 우리의 2026년을 빛내줘서 고마워.",
  ...HIDDEN_PEOPLE_SCENES.flatMap((s) => [s.title, s.subtitle, ...s.people.map((p) => p.name)]),
  "함께 빛나 준 수많은 이름이 모여",
].join("");

export default function SurpriseExperience() {
  const prefersReducedMotion = useReducedMotion();
  const { ensurePlayback } = useMusic();
  // SurpriseGate가 마운트 이후에만 이 컴포넌트를 그리므로 첫 렌더에서 바로 읽어도 서버 렌더와 어긋나지 않는다.
  const [stageMode] = useState(readStageMode);
  /** 무대 모드에서는 "소리를 켜고 시작" 버튼을 누른 뒤에 오프닝부터 시작한다(일반 방문자는 바로 시작). */
  const [stageStarted, setStageStarted] = useState(!stageMode);
  const [introDone, setIntroDone] = useState(false);
  const [montageDone, setMontageDone] = useState(false);
  /** 열두 달의 별자리 다음 "함께 빛난 사람들" 연출이 끝났는지 */
  const [peopleDone, setPeopleDone] = useState(false);
  /** 무대 모드 2027 메시지 연출이 진행 중인지(자동 스크롤은 그동안 멈춰 있다) / 진행자가 그 연출을 멈췄는지. */
  const [messageShowActive, setMessageShowActive] = useState(false);
  const [messageShowHeld, setMessageShowHeld] = useState(false);
  const finalSectionRef = useRef<HTMLElement>(null);
  /** "See you in 2027 ✦" 제목 자체의 ref - 자동 스크롤 정지 조건과 엔딩 영상 트리거
   * 조건 둘 다 이 제목이 viewport 세로 중심에 도달했는지를 기준으로 판단한다. */
  const finalMessageRef = useRef<HTMLHeadingElement>(null);
  const { state, pause, resume, controlRef } = useAutoScroll({
    stopAtRef: finalMessageRef,
    // 오프닝과 사진 몽타주가 모두 끝나기 전에는 자동 스크롤이 절대 움직이지 않는다.
    enabled: !prefersReducedMotion && introDone && montageDone && peopleDone,
  });

  // 자막 글꼴(나눔명조)은 글자 범위별 파일을 화면에 처음 나오는 순간 받는다(preload: false). 첫 재생에서
  // 별자리 도중 새 범위를 받느라 자막이 대체 글꼴로 그려졌다 바뀌지 않게, 연출 자막에 쓰이는 범위만 미리 받는다.
  useEffect(() => {
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-nanum-myeongjo").trim();
    if (family && document.fonts?.load) document.fonts.load(`400 16px ${family}`, CAPTION_TEXT).catch(() => {});
  }, []);

  // 별자리가 나오는 동안 인물 연출 첫 두 장면 이미지를 미리 받아 둔다.
  useEffect(() => {
    if (introDone) preloadHiddenPeopleScenes([0, 1]);
  }, [introDone]);

  const showControl = state === "running" || state === "paused";
  /** 진행자 멈춤/재개 - 메시지 연출 중에는 연출을, 그 밖에는 자동 스크롤을 멈추고 다시 진행한다. */
  const toggleHold = useCallback(() => {
    if (messageShowActive) setMessageShowHeld((h) => !h);
    else if (state === "running") pause();
    else resume();
  }, [messageShowActive, state, pause, resume]);
  const isHolding = messageShowActive ? messageShowHeld : state !== "running";

  // 무대 모드: 스페이스로 자동 스크롤을 멈추거나 다시 진행한다(입력 중이거나 버튼에 포커스가 있으면 그대로 둔다).
  useEffect(() => {
    if (!stageMode || !showControl) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.code !== "Space" || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, button, a, [contenteditable]")) return;
      e.preventDefault();
      toggleHold();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [stageMode, showControl, toggleHold]);

  // 메시지 연출 중 휠·터치·스크롤 키로 직접 움직이면 연출도 멈춘다 - 연출이 끝났다고 자동 스크롤이 저절로
  // 다시 움직이지 않고, 스페이스나 재생 버튼으로만 이어진다(연출 밖의 직접 스크롤은 useAutoScroll이 같은 방식으로 멈춘다).
  useEffect(() => {
    if (!messageShowActive) return;
    const scrollKeys = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"];
    function hold(e: Event) {
      if (e instanceof KeyboardEvent && !scrollKeys.includes(e.key)) return;
      setMessageShowHeld(true);
    }
    window.addEventListener("wheel", hold, { passive: true });
    window.addEventListener("touchmove", hold, { passive: true });
    window.addEventListener("keydown", hold);
    return () => {
      window.removeEventListener("wheel", hold);
      window.removeEventListener("touchmove", hold);
      window.removeEventListener("keydown", hold);
    };
  }, [messageShowActive]);

  // /surprise에 새로 진입할 때는 반드시 맨 처음(Opening/Intro)부터 시작해야 한다.
  // 브라우저나 Next.js router가 이 경로의 이전 스크롤 위치(예: 이전에 마지막
  // 구간까지 내려갔던 위치)를 복원해버리면, 마운트 직후 "See you in 2027 ✦"가
  // 이미 viewport 중심 부근에 있는 것처럼 보여 엔딩 영상이 즉시 트리거되는 원인이
  // 됐다. 마운트 시 한 번만 맨 위로 강제 이동시키고, 이 페이지를 벗어날 때는
  // scrollRestoration을 원래대로 되돌려 다른 페이지의 뒤로가기 동작에 영향을 주지
  // 않는다. 영상 종료 후 "기존 마지막 위치로 복귀"는 라우팅이나 리마운트 없이
  // 같은 페이지가 그대로 떠 있는 상태에서 오버레이만 사라지는 것이라 이 effect가
  // 다시 실행되지 않으며, 그 동작에는 전혀 영향을 주지 않는다.
  useEffect(() => {
    const previousScrollRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    return () => {
      window.history.scrollRestoration = previousScrollRestoration;
    };
  }, []);

  // "See you in 2027 ✦" 도달 여부 확인은 Intro/사진 몽타주가 모두 끝난 뒤에만
  // 시작한다 - 그 전에는(마운트 직후 포함) 절대 엔딩 트리거를 감시하지 않는다.
  const endingTriggerArmed = introDone && montageDone && peopleDone;

  if (!stageStarted) {
    return (
      <main className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-8 bg-bg px-6 text-center">
        <ConstellationPrewarm />
        <span className="font-display text-xs tracking-[0.5em] text-star">THE FINAL PAGE</span>
        <button
          type="button"
          autoFocus
          onClick={() => {
            // 이 클릭(사용자 동작) 안에서 BGM을 시작해 두면, 이후 엔딩 영상도 소리와 함께 재생될 수 있다.
            ensurePlayback();
            setStageStarted(true);
          }}
          className="border border-star/40 px-10 py-4 font-serif-kr text-base tracking-[0.15em] text-text transition-colors hover:border-star hover:text-star"
        >
          소리를 켜고 시작합니다 ✦
        </button>
        <p className="text-xs tracking-[0.1em] text-text-soft/70">무대 모드 · 스페이스로 자동 스크롤을 멈추고 다시 진행할 수 있습니다</p>
      </main>
    );
  }

  return (
    <main className="relative">
      {!introDone && <SurpriseOpening onComplete={() => setIntroDone(true)} />}
      {introDone && !montageDone && (
        <SurpriseConstellation onComplete={() => setMontageDone(true)} />
      )}
      {montageDone && !peopleDone && <SurprisePeople onComplete={() => setPeopleDone(true)} />}

      <SurpriseIntro ready={introDone} />
      <SurpriseMessage />
      <SurpriseMemories />
      <SurpriseMessageStars
        stageAutoScrolling={stageMode && state === "running"}
        held={messageShowHeld}
        onShowStart={() => {
          setMessageShowActive(true);
          setMessageShowHeld(false);
          pause();
        }}
        onShowEnd={() => {
          setMessageShowActive(false);
          setMessageShowHeld(false);
          resume();
        }}
      />
      <SurpriseCredits />
      {/* 별을 누르거나 전체 보기를 열면 자동 스크롤을 멈춘다(다시 진행은 진행자가 스페이스·재생 버튼으로). */}
      <SurpriseStarMap onInteract={() => state === "running" && pause()} />
      <SurpriseFinal sectionRef={finalSectionRef} titleRef={finalMessageRef} />
      <SurpriseEndingVideo finalMessageRef={finalMessageRef} armed={endingTriggerArmed} />

      {showControl && (
        <button
          ref={controlRef}
          type="button"
          onClick={toggleHold}
          className="fixed bottom-6 right-6 z-40 border border-white/15 bg-bg/70 px-3 py-1.5 text-[10px] tracking-[0.15em] text-text-soft backdrop-blur-sm transition-colors hover:border-star hover:text-star"
        >
          {isHolding ? "▶ AUTO SCROLL" : "Ⅱ PAUSE"}
        </button>
      )}
    </main>
  );
}
