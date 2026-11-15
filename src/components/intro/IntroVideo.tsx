"use client";

import { useEffect, useRef } from "react";
import { preload } from "react-dom";
import { motion } from "framer-motion";
import { INTRO_VIDEO_SRC, PHONE_HOME_IMAGE_SRC } from "@/lib/constants";

interface IntroVideoProps {
  /**
   * false인 동안(프렐류드 문구가 떠 있는 동안)은 화면에 보이지 않은 채로 영상만 미리
   * 내려받고, true가 되는 순간 그대로 보이면서 재생을 시작한다. 같은 video 요소를 계속
   * 쓰므로 영상을 두 번 내려받지 않는다.
   */
  active: boolean;
  /** 영상이 자연 종료/SKIP/로딩 실패로 끝났을 때 - 셋 다 다음 단계(스마트폰)로 넘어간다. */
  onFinished: () => void;
}

/**
 * 오프닝 영상 단계. "문자 도착 → 워니가 휴대폰을 확인" 장면만 담당하고, 영상이 끝나는
 * 즉시(자연 종료/SKIP/로딩 실패 모두 동일하게) 스마트폰 단계로 넘어간다. 네이티브
 * controls를 렌더링하지 않고 picture-in-picture/전체화면 진입을 유도할 만한 요소도
 * 두지 않아, 브라우저의 전체화면 비디오 플레이어가 열리지 않는다.
 */
export default function IntroVideo({ active, onFinished }: IntroVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // 프렐류드 동안 로딩이 실패하면 기억해뒀다가, 영상 단계가 되는 순간 다음 단계로 넘긴다
  // (프렐류드 문구를 건너뛰지 않기 위함 - 기존 진행 순서 유지).
  const failedWhileHiddenRef = useRef(false);
  // 부모가 매 렌더마다 새 함수를 넘겨도 아래 effect가 다시 돌지 않도록(재생/미리받기 1회) ref로 둔다.
  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  }, [onFinished]);

  useEffect(() => {
    if (!active) return;
    if (failedWhileHiddenRef.current) {
      onFinishedRef.current();
      return;
    }
    // 기존 autoPlay(muted)와 같은 조건의 재생 시작 - 실패해도 기존처럼 그 자리에 머문다.
    videoRef.current?.play().catch(() => {});
    // 영상이 재생되는 동안 다음 단계(스마트폰 HOME 화면) 이미지를 미리 받아둔다.
    // PhoneIntro의 img와 같은 URL이라 브라우저는 한 번만 내려받는다.
    preload(PHONE_HOME_IMAGE_SRC, { as: "image" });
  }, [active]);

  function handleError() {
    if (active) onFinished();
    else failedWhileHiddenRef.current = true;
  }

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: "easeInOut" }}
      aria-hidden={!active}
      // 숨겨진 동안에도 video는 계속 내려받는다(visibility는 로딩에 영향 없음).
      className={`absolute inset-0 flex items-center justify-center bg-black ${active ? "" : "invisible"}`}
    >
      <video
        ref={videoRef}
        src={INTRO_VIDEO_SRC}
        preload="auto"
        muted
        playsInline
        disablePictureInPicture
        controlsList="nodownload noplaybackrate nofullscreen"
        onEnded={onFinished}
        onError={handleError}
        className="h-full w-full object-contain"
      />

      <button
        type="button"
        onClick={onFinished}
        tabIndex={active ? 0 : -1}
        className="absolute right-4 top-4 z-10 text-[10px] tracking-[0.25em] text-text-soft/60 transition-colors hover:text-text sm:right-6 sm:top-6"
      >
        SKIP
      </button>
    </motion.div>
  );
}
