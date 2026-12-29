"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { useStarFieldCover } from "@/components/effects/StarField";
import { usePauseMusicWhile } from "@/context/MusicContext";
import { INTRO_VIDEO_PATH } from "@/lib/apiPaths";
import { hideAutoCaptions, loadYouTubeApi, preloadYouTubeApi, type YTPlayer } from "@/lib/youtubePlayer";

/**
 * 팬사이트 첫 진입 인트로 영상(시상식 → 워니 수상 → 귀가 → 휴대폰 알림 → 하이라이트, YouTube 일부 공개) - 사이트 안에서 재생한다.
 * - 영상 ID는 GET /api/intro-video(Cloudflare Secret INTRO_VIDEO_ID)에서 받는다. 히든 페이지 연말 결산 영상(YEAR_END_VIDEO_ID)과 별도다.
 *   공개 전에는 미리보기 쿠키가 있을 때만 ID를 알려 주므로, 일반 방문자 화면에는 이 영상이 나오지 않는다.
 * - 준비하는 동안 검은 화면에 별만 은은하게 빛난다. 플레이어가 준비되면 소리와 함께 자동 재생을 시도하고, 브라우저가 막으면
 *   [▶ 인트로 보기] 버튼을 띄운다(누르는 순간 소리와 함께 재생). 그래도 시작되지 않으면 YouTube 플레이어를 그대로 보여 준다(직접 누르기).
 * - 일시정지·음량·전체화면은 YouTube 플레이어 기본 조작으로 한다. 오른쪽 위 [건너뛰기](Esc)는 언제든 쓸 수 있다.
 * - 영상이 끝나거나 건너뛰면 onFinish("watched" | "skipped"), ID가 없거나 불러오지 못하면 onFinish("failed") - 어느 경우든 사이트는 그대로 열린다.
 *   (오버레이를 걷어내는 페이드는 부모의 AnimatePresence exit로 한다 - 걷히는 동안 뒤에서 별 인트로가 검은 화면으로 이어 시작한다.)
 * - 재생 중에는 사이트 BGM을 멈추고, 오버레이가 닫히면 원래대로 되돌린다(사용자가 MUSIC OFF를 골랐다면 켜지 않음).
 */

const YT_ENDED = 0;
const YT_PLAYING = 1;
/** ID 받기·플레이어 스크립트·영상 준비가 이 시간 안에 끝나지 않으면 불러오기 실패로 보고 사이트로 넘어간다. */
const LOAD_TIMEOUT_MS = 15000;
/** 준비가 끝난 뒤 이 시간 안에 자동 재생이 시작되지 않으면 [▶ 인트로 보기] 버튼을 띄운다. */
const AUTOPLAY_WAIT_MS = 1500;
/** 버튼을 누른 뒤에도 이 시간 안에 재생이 시작되지 않으면(일부 모바일) YouTube 플레이어를 직접 누를 수 있게 보여 준다. */
const TAP_WATCHDOG_MS = 3500;
/** 재생 중 입력이 없으면 이 시간 뒤 오른쪽 위 버튼을 숨긴다(영상만 남게). */
const CONTROLS_IDLE_MS = 2500;

export type IntroVideoResult = "watched" | "skipped" | "failed";

interface IntroVideoProps {
  onFinish: (result: IntroVideoResult) => void;
  /** 재생이 실제로 시작된 순간(첫 진입 기록을 남길 때 쓴다). */
  onStart?: () => void;
}

/** 첫 화면에서 미리 불러 둔다 - ID 요청과 YouTube 연결·플레이어 스크립트만(영상·iframe은 만들지 않음). */
let idPromise: Promise<string | null> | null = null;
export function fetchIntroVideoId(): Promise<string | null> {
  if (!idPromise) {
    idPromise = fetch(INTRO_VIDEO_PATH, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ id: string | null }>) : { id: null }))
      .then((data) => (typeof data.id === "string" ? data.id : null))
      .catch(() => null)
      .then((id) => {
        if (id) preloadYouTubeApi();
        else idPromise = null; // 실패는 다음 시도(다시 보기)에서 다시 묻는다.
        return id;
      });
  }
  return idPromise;
}

export default function IntroVideo({ onFinish, onStart }: IntroVideoProps) {
  // 불투명한 전체 화면이 덮는 동안 뒤의 배경 별 캔버스 그리기를 멈춘다.
  useStarFieldCover(true);
  usePauseMusicWhile(true, { outMs: 500, inMs: 1400 });
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const finishedRef = useRef(false);
  const onFinishRef = useRef(onFinish);
  const onStartRef = useRef(onStart);
  useEffect(() => {
    onFinishRef.current = onFinish;
    onStartRef.current = onStart;
  });
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [askTap, setAskTap] = useState(false);
  const [tapped, setTapped] = useState(false);
  const [showPlayer, setShowPlayer] = useState(false);
  const [idle, setIdle] = useState(false);
  const [ended, setEnded] = useState(false);

  function finish(result: IntroVideoResult) {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinishRef.current(result);
  }

  useEffect(() => {
    let cancelled = false;
    fetchIntroVideoId()
      .then((videoId) => {
        if (cancelled) return;
        if (!videoId) return finish("failed");
        return loadYouTubeApi().then((YT) => {
          if (cancelled || !hostRef.current) return;
          playerRef.current = new YT.Player(hostRef.current, {
            videoId,
            host: "https://www.youtube-nocookie.com",
            width: "100%",
            height: "100%",
            playerVars: { autoplay: 1, playsinline: 1, controls: 1, fs: 1, rel: 0, modestbranding: 1, iv_load_policy: 3, cc_load_policy: 0 },
            events: {
              onReady: (e) => {
                setReady(true);
                e.target.playVideo();
              },
              onStateChange: (e) => {
                if (e.data === YT_PLAYING) {
                  hideAutoCaptions(e.target);
                  setStarted(true);
                  setAskTap(false);
                  onStartRef.current?.();
                }
                if (e.data === YT_ENDED) {
                  // 끝 화면(다시 보기·추천 영상)이 닫히는 페이드 동안 비치지 않게 플레이어를 바로 숨긴다(영상 끝은 검은 화면).
                  setEnded(true);
                  finish("watched");
                }
              },
              onError: () => finish("failed"),
            },
          });
        });
      })
      .catch(() => {
        if (!cancelled) finish("failed");
      });
    return () => {
      cancelled = true;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
     
  }, []);

  // 불러오기 시간 초과 - 영상 없이 사이트로.
  useEffect(() => {
    if (ready) return;
    const id = window.setTimeout(() => finish("failed"), LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(id);
     
  }, [ready]);

  // 자동 재생이 막혔으면 [▶ 인트로 보기]
  useEffect(() => {
    if (!ready || started || tapped) return;
    const id = window.setTimeout(() => setAskTap(true), AUTOPLAY_WAIT_MS);
    return () => window.clearTimeout(id);
  }, [ready, started, tapped]);

  // 눌렀는데도 시작되지 않으면 YouTube 플레이어를 직접 누를 수 있게 보여 준다.
  useEffect(() => {
    if (!tapped || started) return;
    const id = window.setTimeout(() => setShowPlayer(true), TAP_WATCHDOG_MS);
    return () => window.clearTimeout(id);
  }, [tapped, started]);

  // 오버레이가 열려 있는 동안 뒤 페이지가 스크롤되지 않게, Esc로 건너뛰기.
  useEffect(() => {
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") finish("skipped");
    }
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
     
  }, []);

  // 재생 중 마우스·터치가 잠시 없으면 오른쪽 위 버튼을 숨긴다(투명하게만 - 영상 위 마우스 움직임은 iframe 안이라 감지되지 않으므로,
  // 숨긴 상태에서도 그 자리에 마우스를 올리면 다시 보이고 바로 누를 수 있게 둔다).
  useEffect(() => {
    if (!started) return;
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
  }, [started]);

  function tapToPlay() {
    setAskTap(false);
    setTapped(true);
    playerRef.current?.playVideo();
  }

  /** 재생이 시작되거나 직접 눌러야 할 때만 영상을 보여 준다 - 그 전에는 준비 중 별만. */
  const revealed = started || showPlayer;

  // Hero <section>은 isolate(별도 쌓임 맥락)라 그 안에서는 상단 메뉴(z-40) 아래에 깔린다 - body로 띄워 메뉴까지 덮는다.
  // (부모가 마운트 이후에만 렌더하므로 document를 바로 써도 된다.)
  return createPortal(
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="워니 2026 인트로 영상"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.7, ease: "easeInOut" }}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black"
    >
      <div
        className={`relative aspect-video w-[min(100vw,calc(100svh*16/9))] transition-opacity ease-out ${ended ? "opacity-0 duration-0" : revealed ? "opacity-100 duration-[900ms]" : "opacity-0 duration-[900ms]"}`}
      >
        <div ref={hostRef} className="absolute inset-0" />
      </div>

      {!revealed && (
        <div role="status" aria-label="인트로 영상 준비 중" className="absolute flex flex-col items-center gap-5">
          <span className="animate-pulse text-xl text-star/70 [text-shadow:0_0_14px_rgba(255,214,140,0.7)]">✦</span>
          {askTap && (
            <motion.button
              type="button"
              autoFocus
              onClick={tapToPlay}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, ease: "easeOut" }}
              className="border border-star/50 bg-black/70 px-8 py-3 font-serif-kr text-sm tracking-[0.15em] text-text transition-colors hover:border-star hover:text-star"
            >
              ▶ 인트로 보기
            </motion.button>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => finish("skipped")}
        className={`absolute right-4 top-4 z-10 border border-white/20 bg-black/50 px-3 py-1.5 text-[11px] tracking-[0.15em] text-white/80 transition-opacity duration-500 hover:border-star hover:text-star sm:right-6 sm:top-6 ${idle ? "opacity-0 focus-visible:opacity-100" : "opacity-100"}`}
      >
        건너뛰기 ✕
      </button>
    </motion.div>,
    document.body
  );
}
