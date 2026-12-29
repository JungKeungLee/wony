"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useStarFieldCover } from "@/components/effects/StarField";

/**
 * 히든 페이지 마지막 [HOME으로 돌아가기]를 누르면 나오는 "2026년 연말 결산 영상"(YouTube 일부 공개 영상).
 * - YouTube 플레이어 스크립트·iframe은 이 오버레이가 열릴 때(버튼을 누른 뒤)에만 불러온다.
 * - 버튼 클릭(사용자 동작) 직후에 열리므로 소리와 함께 자동 재생을 시도하고, 브라우저가 막으면 YouTube 재생 버튼이 보인다.
 * - 마지막 화면이 보일 때 플레이어 스크립트를 미리 받아 두고(preloadYouTubeApi), 영상이 준비되는 동안에는 검은 화면에
 *   작은 별만 은은하게 빛나다가 재생이 시작되면 영상이 부드럽게 떠오른다.
 * - 영상이 끝나면 마무리 문구와 그 아래 [HOME으로 돌아가기] 버튼만 차례로 나타난다(자동 이동 없음).
 *   재생 중에도 오른쪽 위 [건너뛰기]로 바로 HOME에 갈 수 있다(Esc도 같다).
 * - 브라우저가 소리 있는 자동 재생을 막아 PLAY_WATCHDOG_MS 안에 재생이 시작되지 않으면 [영상 재생] 버튼을 띄운다(누르면 재생).
 * - 영상을 불러오지 못하면(삭제·퍼가기 금지·플레이어 로딩 시간 초과 등) 안내와 함께 HOME 버튼만 보여준다.
 */

type YTPlayer = { playVideo: () => void; seekTo: (s: number, allow: boolean) => void; destroy: () => void; getPlayerState?: () => number };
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

/** 마지막 화면이 보일 때 미리 부른다 - YouTube 연결을 열고 플레이어 스크립트만 받아 둔다(영상·iframe은 만들지 않음). */
export function preloadYouTubeApi() {
  if (typeof document === "undefined") return;
  for (const href of ["https://www.youtube-nocookie.com", "https://i.ytimg.com"]) {
    if (document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) continue;
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = href;
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);
  }
  loadYouTubeApi().catch(() => {});
}

const YT_ENDED = 0;
const YT_PLAYING = 1;
/** 플레이어 스크립트·영상 준비가 이 시간 안에 끝나지 않으면 불러오기 실패로 본다. */
const LOAD_TIMEOUT_MS = 15000;
/** 준비가 끝난 뒤 이 시간 안에 재생이 시작되지 않으면 자동 재생이 막힌 것으로 보고 [영상 재생] 버튼을 띄운다. */
const PLAY_WATCHDOG_MS = 3500;
/** 영상이 끝난 뒤 보여주는 마무리 문구. */
const END_LINE = "이것으로 정말, 2026년의 한 해가 마무리되었습니다.";
/** 재생 중 입력이 없으면 이 시간 뒤 오른쪽 위 버튼을 숨긴다(영상만 남게). */
const CONTROLS_IDLE_MS = 2500;

interface YearEndVideoProps {
  videoId: string;
  onHome: () => void;
}

export default function YearEndVideo({ videoId, onHome }: YearEndVideoProps) {
  // 불투명한 전체 화면이 덮는 동안 뒤의 배경 별 캔버스 그리기를 멈춘다(보이지 않는 매 프레임 그리기 제거).
  useStarFieldCover(true);
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [idle, setIdle] = useState(false);
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);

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
            onReady: (e) => {
              setReady(true);
              e.target.playVideo();
            },
            onStateChange: (e) => {
              if (e.data === YT_PLAYING) {
                setStarted(true);
                setNeedsTap(false);
              }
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

  // 불러오기 시간 초과
  useEffect(() => {
    if (ready || failed) return;
    const id = window.setTimeout(() => setFailed(true), LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [ready, failed]);

  // 자동 재생이 막혔는지 확인
  useEffect(() => {
    if (!ready || started || failed) return;
    const id = window.setTimeout(() => setNeedsTap(true), PLAY_WATCHDOG_MS);
    return () => window.clearTimeout(id);
  }, [ready, started, failed]);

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

  function tapToPlay() {
    setNeedsTap(false);
    playerRef.current?.playVideo();
  }

  const showEnd = ended || failed;
  /** 재생이 시작되거나(또는 직접 눌러야 할 때) 영상을 보여준다 - 그 전에는 준비 중 별만. */
  const revealed = started || needsTap;

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="2026년 연말 결산 영상"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.6, ease: "easeOut" }}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black"
    >
      <div
        className={`relative aspect-video w-[min(100vw,calc(100svh*16/9))] transition-opacity duration-[900ms] ease-out ${revealed ? "opacity-100" : "opacity-0"}`}
      >
        <div ref={hostRef} className="absolute inset-0" />
      </div>

      {!revealed && !showEnd && (
        <span
          aria-label="영상 준비 중"
          role="status"
          className="absolute animate-pulse text-xl text-star/70 [text-shadow:0_0_14px_rgba(255,214,140,0.7)]"
        >
          ✦
        </span>
      )}

      {!showEnd && (
        <button
          type="button"
          onClick={onHome}
          className={`absolute right-4 top-4 z-10 border border-white/20 bg-black/50 px-3 py-1.5 text-[11px] tracking-[0.15em] text-white/80 transition-opacity duration-500 hover:border-star hover:text-star sm:right-6 sm:top-6 ${idle ? "pointer-events-none opacity-0" : "opacity-100"}`}
        >
          건너뛰기 ✕
        </button>
      )}

      {needsTap && !showEnd && (
        <button
          type="button"
          autoFocus
          onClick={tapToPlay}
          className="absolute z-10 border border-star/50 bg-black/70 px-8 py-3 font-serif-kr text-sm tracking-[0.15em] text-text transition-colors hover:border-star hover:text-star"
        >
          ▶ 영상 재생
        </button>
      )}

      {showEnd && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.2, ease: "easeOut" }}
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-10 bg-[#04050b] px-6 text-center"
        >
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1.4, ease: "easeOut", delay: 0.6 }}
            className="max-w-xl break-keep font-serif-kr text-base leading-relaxed text-text sm:text-xl"
          >
            {failed ? "영상을 불러오지 못했습니다." : END_LINE}
          </motion.p>
          <motion.button
            type="button"
            autoFocus
            onClick={onHome}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1, ease: "easeOut", delay: failed ? 0.6 : 2.2 }}
            className="border border-text-soft/40 px-8 py-3 text-sm tracking-[0.2em] text-text transition-colors hover:border-star hover:text-star"
          >
            [ HOME으로 돌아가기 ]
          </motion.button>
        </motion.div>
      )}
    </motion.div>
  );
}
