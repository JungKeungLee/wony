"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { preload } from "react-dom";
import { motion } from "framer-motion";
import { HERO_BACKGROUND_IMAGE, INTRO_VIDEO_SRC } from "@/lib/constants";

export interface IntroVideoHandle {
  /**
   * 영상을 불러와 소리와 함께 재생을 시작한다. 브라우저가 소리 재생을 허용하도록 반드시
   * '인트로 재생' 버튼의 클릭 처리 안에서 바로 호출해야 한다. 그 전까지는 영상을 전혀
   * 내려받지 않는다(src가 비어 있음).
   */
  start: () => void;
}

interface IntroVideoProps {
  ref?: Ref<IntroVideoHandle>;
  /** true가 되면 화면에 보인다('인트로 재생'을 누른 뒤). false인 동안은 보이지 않는다. */
  active: boolean;
  /** 영상이 자연 종료/건너뛰기/로딩·재생 실패로 끝났을 때 - 모두 메인 화면으로 넘어간다. */
  onFinished: () => void;
}

/**
 * 오프닝 영상 단계. 영상은 '인트로 재생' 버튼을 누르는 순간 불러와 소리와 함께 재생하고,
 * 끝나거나(자연 종료) 건너뛰거나 불러오기에 실패하면 곧바로 onFinished로 메인에 들어간다.
 * 네이티브 controls를 렌더링하지 않고 picture-in-picture/전체화면 진입을 유도할 만한
 * 요소도 두지 않아, 브라우저의 전체화면 비디오 플레이어가 열리지 않는다.
 */
export default function IntroVideo({ ref, active, onFinished }: IntroVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const volumeButtonRef = useRef<HTMLButtonElement>(null);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const finishedRef = useRef(false);
  // 부모가 매 렌더마다 새 함수를 넘겨도 한 번만 끝나도록 ref로 둔다.
  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  }, [onFinished]);

  function syncVolume() {
    const video = videoRef.current;
    if (!video) return;
    setVolume(video.volume);
    setMuted(video.muted);
  }

  function changeVolume(value: number) {
    const video = videoRef.current;
    if (!video) return;
    video.volume = value;
    video.muted = value === 0;
    syncVolume();
  }

  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    const isSilent = video.muted || video.volume === 0;
    if (video.volume === 0) video.volume = 1;
    video.muted = !isSilent;
    syncVolume();
  }

  function finish() {
    if (finishedRef.current) return;
    finishedRef.current = true;
    videoRef.current?.pause();
    onFinishedRef.current();
  }

  useImperativeHandle(ref, () => ({
    start() {
      const video = videoRef.current;
      if (!video) {
        finish();
        return;
      }
      video.src = INTRO_VIDEO_SRC;
      video.muted = false;
      video.play().catch(() => {
        // 소리 포함 재생이 막힌 환경이면 소리 없이라도 재생하고, 그마저 안 되면 메인으로 넘어간다.
        video.muted = true;
        video.play().catch(() => finish());
      });
    },
  }));

  // 영상이 재생되는 동안 다음 화면(메인 Hero) 배경 이미지를 미리 받아둔다.
  // Hero의 next/image(priority)와 같은 URL이라 브라우저는 한 번만 내려받는다.
  useEffect(() => {
    if (active && HERO_BACKGROUND_IMAGE) preload(HERO_BACKGROUND_IMAGE, { as: "image" });
  }, [active]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: "easeInOut" }}
      aria-hidden={!active}
      className={`absolute inset-0 flex items-center justify-center bg-black ${active ? "" : "invisible"}`}
    >
      <video
        ref={videoRef}
        playsInline
        preload="auto"
        disablePictureInPicture
        controlsList="nodownload noplaybackrate nofullscreen"
        onVolumeChange={syncVolume}
        onEnded={finish}
        onError={() => {
          // src를 넣기 전(재생 버튼 전)에는 오류가 날 일이 없지만, 혹시 모를 경우는 무시한다.
          if (videoRef.current?.getAttribute("src")) finish();
        }}
        className="h-full w-full object-contain"
      />

      {active && (
        <div className="absolute right-4 top-4 z-10 flex items-center gap-3 rounded-full bg-black/75 px-3 text-white sm:right-6 sm:top-6">
          <div role="group" aria-label="인트로 소리" className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              aria-label="인트로 음소거"
              aria-pressed={muted || volume === 0}
              className="min-h-11 whitespace-nowrap text-xs"
            >
              {muted || volume === 0 ? "음소거 해제" : "음소거"}
            </button>
            <button
              ref={volumeButtonRef}
              type="button"
              aria-expanded={volumeOpen}
              onClick={() => setVolumeOpen((open) => !open)}
              className="min-h-11 whitespace-nowrap text-xs"
            >
              볼륨
            </button>
            {volumeOpen && (
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={muted ? 0 : Math.round(volume * 100)}
                onChange={(event) => changeVolume(event.currentTarget.valueAsNumber / 100)}
                onPointerUp={() => {
                  setVolumeOpen(false);
                  volumeButtonRef.current?.focus();
                }}
                onPointerCancel={() => setVolumeOpen(false)}
                onKeyDown={(event) => {
                  if (event.key !== "Escape" && event.key !== "Enter") return;
                  event.preventDefault();
                  setVolumeOpen(false);
                  volumeButtonRef.current?.focus();
                }}
                aria-label="인트로 볼륨"
                className="h-11 w-20 accent-white sm:w-28"
              />
            )}
          </div>
          <button
            type="button"
            onClick={finish}
            className="min-h-11 whitespace-nowrap text-xs"
          >
            건너뛰기
          </button>
        </div>
      )}
    </motion.div>
  );
}
