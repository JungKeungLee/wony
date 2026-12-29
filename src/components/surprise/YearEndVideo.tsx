"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useStarFieldCover } from "@/components/effects/StarField";
import { hideAutoCaptions, loadYouTubeApi, preloadYouTubeApi, type YTPlayer } from "@/lib/youtubePlayer";

export { preloadYouTubeApi };

/**
 * 히든 페이지 마지막 [HOME으로 돌아가기]를 누르면 나오는 파이널 엔딩 영상(YouTube 일부 공개 영상).
 * - YouTube 플레이어 스크립트·iframe은 이 오버레이가 열릴 때(버튼을 누른 뒤)에만 불러온다.
 * - 버튼 클릭(사용자 동작) 직후에 열리므로 소리와 함께 자동 재생을 시도하고, 브라우저가 막으면 YouTube 재생 버튼이 보인다.
 * - 마지막 화면이 보일 때 플레이어 스크립트를 미리 받아 두고(preloadYouTubeApi), 영상이 준비되는 동안에는 검은 화면에
 *   작은 별만 은은하게 빛나다가 재생이 시작되면 영상이 부드럽게 떠오른다.
 * - 마무리 문구는 영상 안에 들어 있으므로, 영상이 끝나면 어두운 화면에 [HOME으로 돌아가기] 버튼만 천천히 나타난다
 *   (자동 이동·카운트다운 없음).
 *   재생 중에도 오른쪽 위 [건너뛰기]로 바로 HOME에 갈 수 있다(Esc도 같다).
 * - 브라우저가 소리 있는 자동 재생을 막아 PLAY_WATCHDOG_MS 안에 재생이 시작되지 않으면 [영상 재생] 버튼을 띄운다(누르면 재생).
 * - 영상을 불러오지 못하면(삭제·퍼가기 금지·플레이어 로딩 시간 초과 등) 안내와 함께 [다시 시도]·[HOME] 버튼을 보여준다.
 */

const YT_ENDED = 0;
const YT_PLAYING = 1;
/** 플레이어 스크립트·영상 준비가 이 시간 안에 끝나지 않으면 불러오기 실패로 본다. */
const LOAD_TIMEOUT_MS = 15000;
/** 준비가 끝난 뒤 이 시간 안에 재생이 시작되지 않으면 자동 재생이 막힌 것으로 보고 [영상 재생] 버튼을 띄운다. */
const PLAY_WATCHDOG_MS = 3500;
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
  /** [다시 시도]를 누를 때마다 올려서 플레이어를 새로 만든다. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !host) return;
        // YouTube가 이 요소를 iframe으로 바꿔 끼우므로 React가 관리하지 않는 자식 요소에 붙인다([다시 시도] 때 새로 만든다).
        const mount = document.createElement("div");
        host.replaceChildren(mount);
        playerRef.current = new YT.Player(mount, {
          videoId,
          host: "https://www.youtube-nocookie.com",
          width: "100%",
          height: "100%",
          playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, iv_load_policy: 3, cc_load_policy: 0 },
          events: {
            onReady: (e) => {
              setReady(true);
              e.target.playVideo();
            },
            onStateChange: (e) => {
              if (e.data === YT_PLAYING) {
                hideAutoCaptions(e.target);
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
      host?.replaceChildren();
    };
  }, [videoId, attempt]);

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

  // 마우스·터치가 잠시 없으면 오른쪽 위 버튼을 숨긴다(투명하게만 - 영상 위 마우스 움직임은 iframe 안이라 감지되지 않으므로,
  // 숨긴 상태에서도 그 자리에 마우스를 올리면 다시 보이고 바로 누를 수 있게 둔다).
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

  function retry() {
    setFailed(false);
    setReady(false);
    setStarted(false);
    setNeedsTap(false);
    setAttempt((n) => n + 1);
  }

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
      aria-label="파이널 엔딩 영상"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.6, ease: "easeOut" }}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black"
    >
      <div
        className={`relative aspect-video w-[min(100vw,calc(100svh*16/9))] transition-opacity ease-out ${showEnd ? "opacity-0 duration-0" : revealed ? "opacity-100 duration-[900ms]" : "opacity-0 duration-[900ms]"}`}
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
          className={`absolute right-4 top-4 z-10 border border-white/20 bg-black/50 px-3 py-1.5 text-[11px] tracking-[0.15em] text-white/80 transition-opacity duration-500 hover:border-star hover:text-star sm:right-6 sm:top-6 ${idle ? "opacity-0 focus-visible:opacity-100" : "opacity-100"}`}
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
          transition={{ duration: failed ? 0.8 : 2, ease: "easeOut" }}
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-8 bg-black px-6 text-center"
        >
          {failed && (
            <p className="max-w-xl break-keep font-serif-kr text-base leading-relaxed text-text sm:text-lg">
              영상을 불러오지 못했습니다.
            </p>
          )}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1.6, ease: "easeOut", delay: failed ? 0.3 : 1.8 }}
            className="flex flex-wrap items-center justify-center gap-4"
          >
            {failed && (
              <button
                type="button"
                autoFocus
                onClick={retry}
                className="border border-star/50 px-8 py-3 text-sm tracking-[0.2em] text-text transition-colors hover:border-star hover:text-star"
              >
                [ 다시 시도 ]
              </button>
            )}
            <button
              type="button"
              autoFocus={!failed}
              onClick={onHome}
              className="border border-text-soft/40 px-8 py-3 text-sm tracking-[0.2em] text-text transition-colors hover:border-star hover:text-star"
            >
              [ HOME으로 돌아가기 ]
            </button>
          </motion.div>
        </motion.div>
      )}
    </motion.div>
  );
}
