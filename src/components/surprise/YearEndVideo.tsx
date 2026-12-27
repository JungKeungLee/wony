"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

/**
 * 히든 페이지 마지막 [HOME으로 돌아가기]를 누르면 나오는 "2026년 연말 결산 영상"(YouTube 일부 공개 영상).
 * - YouTube 플레이어 스크립트·iframe은 이 오버레이가 열릴 때(버튼을 누른 뒤)에만 불러온다.
 * - 버튼 클릭(사용자 동작) 직후에 열리므로 소리와 함께 자동 재생을 시도하고, 브라우저가 막으면 YouTube 재생 버튼이 보인다.
 * - 영상이 끝나면 [HOME으로 돌아가기]·[다시 보기]를 보여준다. 재생 중에도 오른쪽 위 [HOME으로]로 바로 갈 수 있다.
 * - 영상을 불러오지 못하면(삭제·퍼가기 금지 등) 안내와 함께 HOME 버튼만 보여준다.
 */

type YTPlayer = { playVideo: () => void; seekTo: (s: number, allow: boolean) => void; destroy: () => void };
type YTNamespace = {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      host?: string;
      width?: string;
      height?: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: (e: { target: YTPlayer }) => void;
        onStateChange?: (e: { data: number; target: YTPlayer }) => void;
        onError?: () => void;
      };
    }
  ) => YTPlayer;
};
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;
function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      if (window.YT) resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      reject(new Error("youtube-api"));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

const YT_ENDED = 0;
/** 재생 중 입력이 없으면 이 시간 뒤 오른쪽 위 버튼을 숨긴다(영상만 남게). */
const CONTROLS_IDLE_MS = 2500;

interface YearEndVideoProps {
  videoId: string;
  onHome: () => void;
}

export default function YearEndVideo({ videoId, onHome }: YearEndVideoProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return;
        playerRef.current = new YT.Player(hostRef.current, {
          videoId,
          host: "https://www.youtube-nocookie.com",
          width: "100%",
          height: "100%",
          playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, iv_load_policy: 3 },
          events: {
            onReady: (e) => e.target.playVideo(),
            onStateChange: (e) => {
              if (e.data === YT_ENDED) setEnded(true);
            },
            onError: () => setFailed(true),
          },
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [videoId]);

  // 오버레이가 열려 있는 동안 뒤 페이지가 스크롤되지 않게, Esc로 HOME.
  useEffect(() => {
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onHome();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onHome]);

  // 마우스·터치가 잠시 없으면 오른쪽 위 버튼을 숨긴다.
  useEffect(() => {
    let timer = window.setTimeout(() => setIdle(true), CONTROLS_IDLE_MS);
    function wake() {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), CONTROLS_IDLE_MS);
    }
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
    };
  }, []);

  function replay() {
    setEnded(false);
    playerRef.current?.seekTo(0, true);
    playerRef.current?.playVideo();
  }

  const showEnd = ended || failed;

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="2026년 연말 결산 영상"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.8, ease: "easeOut" }}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black"
    >
      <div className="relative aspect-video w-[min(100vw,calc(100svh*16/9))]">
        <div ref={hostRef} className="absolute inset-0" />
      </div>

      {!showEnd && (
        <button
          type="button"
          onClick={onHome}
          className={`absolute right-4 top-4 z-10 border border-white/20 bg-black/50 px-3 py-1.5 text-[11px] tracking-[0.15em] text-white/80 transition-opacity duration-500 hover:border-star hover:text-star sm:right-6 sm:top-6 ${idle ? "pointer-events-none opacity-0" : "opacity-100"}`}
        >
          HOME으로 ✕
        </button>
      )}

      {showEnd && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1, ease: "easeOut" }}
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-6 bg-[#04050b]/[0.92] px-6 text-center"
        >
          <span className="font-display text-xs tracking-[0.5em] text-star">THANK YOU FOR 2026</span>
          {failed && (
            <p className="font-serif-kr text-sm text-text-soft">영상을 불러오지 못했습니다.</p>
          )}
          <div className="flex flex-col items-center gap-3 sm:flex-row">
            <button
              type="button"
              autoFocus
              onClick={onHome}
              className="border border-text-soft/40 px-8 py-3 text-sm tracking-[0.2em] text-text transition-colors hover:border-star hover:text-star"
            >
              [ HOME으로 돌아가기 ]
            </button>
            {ended && !failed && (
              <button
                type="button"
                onClick={replay}
                className="px-5 py-3 text-xs tracking-[0.2em] text-text-soft transition-colors hover:text-star"
              >
                다시 보기 ↺
              </button>
            )}
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}
