"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useMusic } from "@/context/MusicContext";
import {
  SURPRISE_ENDING_VIDEO_SRC,
  SURPRISE_ENDING_VIDEO_STREAM_SRC,
  SURPRISE_ENDING_VIDEO_STREAM_TYPE,
} from "@/lib/constants";
import EndingStarConvergence, { CONVERGENCE_TOTAL_MS } from "./EndingStarConvergence";

/** BGM이 이 시간(ms)에 걸쳐 서서히 무음이 된 뒤 멈춘다. */
const BGM_FADE_MS = 2000;
/** 재생 중 입력이 없으면 이 시간 뒤 볼륨 버튼이 사라진다. */
const CONTROLS_IDLE_MS = 2500;
const DEFAULT_ENDING_VOLUME = 0.5;
/** 영상 종료 후 오버레이가 사라지는 fade-out 시간(초) - 검은 화면 없이 이 시간
 * 동안 서서히 투명해지면서 뒤에 있던 SURPRISE 페이지가 다시 드러난다. */
const OVERLAY_EXIT_DURATION_S = 1.8;
/** "See you in 2027 ✦" 제목이 viewport 세로 중심 부근(±이 비율만큼)에 들어오면
 * 트리거 조건을 만족한 것으로 본다. useAutoScroll의 CENTER_STOP_TOLERANCE_RATIO와
 * 반드시 같은 값을 쓴다 - 자동 스크롤이 멈추는 지점과 엔딩이 시작되는 지점이
 * 어긋나면 안 되기 때문이다. */
const CENTER_TRIGGER_TOLERANCE_RATIO = 0.125;
/** 자동 스크롤이 멈춘 뒤, "See you in 2027 ✦" 화면만 잠깐 더 보여주는 시간(ms). */
const HOLD_BEFORE_VIDEO_MS = 500;
/** 재생 단계에 들어선 뒤 이 시간 안에 실제 재생이 시작되지 않으면(느린 회선·자동재생 보류 등)
 * [마지막 영상 보기] 버튼을 함께 보여준다 - 자동재생이 항상 보장되지는 않기 때문이다. */
const PLAYBACK_WATCHDOG_MS = 8000;
/** 재생 시점에 미리 받기가 이 시간(초) 안에 끝날 것으로 보이면, 새로 받지 않고 끝날 때까지
 * 기다렸다가 미리 받은 영상으로 시작한다(오버레이 fade-in 1.2초 안에 시작되는 범위). */
const PREFETCH_FINISH_WAIT_S = 1;
/** 위 대기가 길어지면(속도가 갑자기 떨어진 경우) 이 시간 뒤에는 기다리지 않고 원래 주소로 재생한다. */
const PREFETCH_WAIT_MAX_MS = 1500;

/** idle: 아직 트리거 전(영상은 숨긴 채 미리 받는 중) · holding: 0.5초 대기 · playing: 오버레이
 * 표시+재생 · finished: 재생이 끝나 오버레이가 fade-out되는 중/끝난 상태(다시 트리거되지 않음). */
type Stage = "idle" | "holding" | "playing" | "finished";

interface SurpriseEndingVideoProps {
  /** "See you in 2027 ✦" 제목의 ref(SurpriseFinal이 붙인다). 이 제목이 viewport
   * 세로 중심 부근에 들어오는 순간을 기준으로 엔딩을 시작한다 - 페이지 맨
   * 아래까지 내려갈 필요는 없다. */
  finalMessageRef: RefObject<HTMLElement | null>;
  /** Intro/사진 몽타주가 모두 끝난 뒤에만 true - false인 동안은(마운트 직후 포함)
   * 중심 도달 여부를 절대 확인하지 않는다. "/surprise 진입 자체"가 영상 시작
   * 조건이 되는 것을 막기 위한 게이트다. */
  armed: boolean;
}

/** el의 세로 중심이 viewport 세로 중심에 얼마나 가까운지 확인한다(useAutoScroll의
 * isNearViewportCenter와 동일한 기준 - 정확히 1px 단위로 맞을 필요는 없다). */
function isNearViewportCenter(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  const elementCenter = rect.top + rect.height / 2;
  const viewportCenter = window.innerHeight / 2;
  const tolerance = window.innerHeight * CENTER_TRIGGER_TOLERANCE_RATIO;
  return Math.abs(elementCenter - viewportCenter) <= tolerance;
}

/**
 * SURPRISE 맨 마지막 진짜 엔딩. "See you in 2027 ✦" 제목이(자동 스크롤이든 사용자가
 * 직접 스크롤했든) viewport 세로 중심 부근에 들어오는 순간을 감지해서, 자동
 * 스크롤이 같은 조건으로 멈춘 직후 약 0.5초 그 화면을 더 보여준 뒤 전체화면
 * 오버레이로 전환되어 엔딩 영상이 자동재생된다.
 *
 * 재생 시도 순서(각 단계는 hasStartedPlaybackRef로 한 번만 실행되고, 실제로
 * onPlaying이 발생하면 그 즉시 이후 시도를 전부 멈춘다):
 *   1차 - 소리 포함 자동재생 시도
 *   2차 - 실패하면 muted 자동재생 시도(성공해도 이후 다시 unmute를 시도하지
 *         않는다 - 이미 재생 중인 영상을 사용자 제스처 없이 unmute하면 브라우저가
 *         autoplay 정책을 재적용해 다시 paused로 되돌리는 경우가 있어서, 그게
 *         "화면은 보이는데 재생이 시작되지 않는" 것처럼 보이는 원인이었다)
 *   3차 - 그마저 실패하면 [마지막 영상 보기] 버튼을 보여주고, 클릭(사용자 제스처)
 *         안에서 소리 포함 play()를 다시 시도한다
 *
 * 영상이 끝나면 검은 화면이나 마무리 문구로 전환하지 않는다 - 오버레이만 천천히
 * fade-out되고, 그 뒤에 계속 마운트돼 있던 /surprise 페이지(SurpriseFinal 등)가
 * 스크롤 위치 그대로 다시 드러난다. route 이동도, 리로드도, 자동스크롤 재개도,
 * BGM 재생도 전혀 일어나지 않는다 - 그냥 오버레이 하나가 사라질 뿐이다.
 *
 * 페이지당(이 컴포넌트가 마운트돼 있는 동안) 딱 한 번만 트리거된다 - 스크롤을
 * 위아래로 왔다 갔다 해도, 제목이 다시 중심 부근에 들어와도 처음부터 다시
 * 재생되지 않는다.
 *
 * armed prop이 true가 되기 전(Intro/사진 몽타주 진행 중, 마운트 직후 포함)에는
 * 중심 도달 여부를 아예 확인하지 않는다 - "/surprise 진입" 자체가 영상 시작
 * 조건이 되지 않게 막기 위한 게이트다.
 *
 * 미리 받기(cloudflare 브랜치): video 요소는 이 컴포넌트가 마운트되는 순간(= /surprise 진입,
 * 별 7개를 모은 사람만 도달)부터 화면에 보이지 않는 오버레이 안에 preload="auto"로 존재해
 * 영상을 미리 내려받는다. 재생은 기존과 똑같이 오버레이가 나타나는 시점(playing)에만
 * 시작하고, 같은 요소를 그대로 쓰므로 영상을 두 번 내려받지 않는다. 오버레이의 fade-in/
 * fade-out 시간과 순서는 예전(마운트/언마운트 방식)과 동일하다.
 */
export default function SurpriseEndingVideo({ finalMessageRef, armed }: SurpriseEndingVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const { fadeOutAndStop } = useMusic();

  const [stage, setStage] = useState<Stage>("idle");
  /** 재생이 끝난 뒤 fade-out 애니메이션까지 마치면 true - 오버레이를 다시 완전히 숨긴다. */
  const [exitDone, setExitDone] = useState(false);
  const [needsManualStart, setNeedsManualStart] = useState(false);
  /** 소리 포함 자동재생이 막혀 무음으로 재생 중이면 true - [소리 켜기] 버튼을 보여준다. */
  const [playingMuted, setPlayingMuted] = useState(false);
  /** 메시지 별이 모여 영상이 되는 전환이 끝났는지 - holding 단계에서 시작해 오버레이가 덮은 뒤 끝난다. */
  const [convergenceDone, setConvergenceDone] = useState(false);
  const showConvergence =
    !prefersReducedMotion && !convergenceDone && (stage === "holding" || stage === "playing");
  const [volume, setVolume] = useState(DEFAULT_ENDING_VOLUME);
  const [volumeOpen, setVolumeOpen] = useState(false);
  /** 재생 중 마우스가 잠시 멈추면 볼륨 버튼을 숨긴다 - 방송 화면에 영상만 남게(움직이면 다시 보인다). */
  const [controlsIdle, setControlsIdle] = useState(false);
  const volumeButtonRef = useRef<HTMLButtonElement>(null);
  const hasTriggeredRef = useRef(false);
  /** canplay 등 이벤트 핸들러에서 "지금 재생해도 되는 단계인지"를 확인하기 위한 ref -
   * 미리 받는 동안(idle/holding) canplay가 와도 절대 재생하지 않는다. */
  const stageRef = useRef<Stage>("idle");
  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);
  /** 미리 받는 동안 오류가 났는지 - 재생 단계에 들어설 때 네트워크 주소로 다시 불러온다. */
  const preloadFailedRef = useRef(false);
  /** 미리 받은 영상 전체(Blob)의 object URL. 재생 시점에 준비돼 있으면 네트워크 없이 재생한다. */
  const blobUrlRef = useRef<string | null>(null);
  const preloadAbortRef = useRef<AbortController | null>(null);
  /** 미리 받기 진행 상황 - 재생 시점에 "곧 끝나는지"를 판단하는 데 쓴다. */
  const prefetchRef = useRef({ received: 0, total: 0, startedAt: 0, done: false });
  /** 재생 단계에서 곧 끝날 미리 받기를 기다리는 중이면, 끝나는 순간 부를 함수. */
  const onPrefetchDoneRef = useRef<(() => void) | null>(null);
  /** MediaSource로 받는 중(또는 다 받음)이면 true - video가 이미 받는 만큼 영상을 갖고 있으므로,
   * 재생 시점에 다 못 받았어도 새로 요청하지 않고 그대로 재생한다. */
  const streamingRef = useRef(false);

  // /surprise 진입(= 이 컴포넌트 마운트, 별 7개를 모은 사람만 도달) 순간부터 영상 전체를
  // 한 번 내려받는다. Chrome은 재생 전인 video의 preload를 약 3MB(2~3초 분량)에서 멈추고, 운영 정적
  // 파일 서버는 Range 요청을 받지 않아(항상 처음부터 전체를 보낸다) video가 나중에 이어 받으면 앞부분을
  // 다시 받게 된다 - 그래서 fetch 한 번으로 끝까지 받는다. 재생은 오버레이가 나타나는 playing 단계에서만.
  //  - MediaSource 지원 브라우저: 조각 MP4(v4)를 받는 즉시 video에 넣는다. 재생 시점에 다 못 받았어도
  //    받은 데까지 바로 재생하고 나머지는 같은 요청으로 계속 이어 받는다(다시 받는 일이 없다).
  //  - 그 외(iPhone Safari 등): v3 전체를 받아 Blob으로 연결한다(아래 prefetch).
  //
  // 사전 로딩 제한: 오프닝과 사진 몽타주가 끝난 뒤(armed)부터 받기 시작한다 - 그 전에는 몽타주 사진과
  // BGM이 먼저 회선을 쓰도록 양보한다. 엔딩까지는 그 뒤로도 본문 전체를 지나야 하므로 시간이 충분하다.
  const prefetchStartedRef = useRef(false);
  useEffect(() => {
    if (!armed || prefetchStartedRef.current) return;
    prefetchStartedRef.current = true;
    const controller = new AbortController();
    preloadAbortRef.current = controller;
    const progress = prefetchRef.current;
    progress.startedAt = performance.now();

    async function stream(video: HTMLVideoElement) {
      const mediaSource = new MediaSource();
      const objectUrl = URL.createObjectURL(mediaSource);
      streamingRef.current = true;
      video.dataset.prefetch = "stream:0";
      video.src = objectUrl;
      await new Promise<void>((resolve) => mediaSource.addEventListener("sourceopen", () => resolve(), { once: true }));
      URL.revokeObjectURL(objectUrl);
      if (controller.signal.aborted) return;
      const buffer = mediaSource.addSourceBuffer(SURPRISE_ENDING_VIDEO_STREAM_TYPE);
      const append = (chunk: Uint8Array<ArrayBuffer>) =>
        new Promise<void>((resolve, reject) => {
          buffer.addEventListener("updateend", () => resolve(), { once: true });
          buffer.addEventListener("error", () => reject(new Error("SourceBuffer append 실패")), { once: true });
          buffer.appendBuffer(chunk);
        });

      const response = await fetch(SURPRISE_ENDING_VIDEO_STREAM_SRC, { signal: controller.signal, priority: "low" });
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      progress.total = Number(response.headers.get("content-length")) || 0;
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        await append(value);
        progress.received += value.byteLength;
        video.dataset.prefetch = `stream:${progress.received}`;
        // 영상 트랙이 오디오보다 0.07초 늦게 시작한다(B프레임) - 시작 위치가 그 빈틈에 걸려 멈춰 있지 않게
        // 처음 받은 구간의 시작으로 옮긴다(재생 전, 화면에 보이지 않을 때만).
        const start = video.buffered.length ? video.buffered.start(0) : 0;
        if (!hasStartedPlaybackRef.current && start > video.currentTime && start < 1) video.currentTime = start;
      }
      if (mediaSource.readyState === "open") mediaSource.endOfStream();
      progress.done = true;
      video.dataset.prefetch = `done:${progress.received}`;
    }

    async function prefetch() {
      const response = await fetch(SURPRISE_ENDING_VIDEO_SRC, { signal: controller.signal, priority: "low" });
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      progress.total = Number(response.headers.get("content-length")) || 0;
      // 받은 양을 세면서 읽는다(재생 시점에 "곧 끝나는지" 판단용). 받은 조각은 그대로 하나의 Blob이 된다.
      const reader = response.body.getReader();
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        progress.received += value.byteLength;
      }
      progress.done = true;
      const videoEl = videoRef.current;
      if (videoEl) videoEl.dataset.prefetch = `done:${progress.received}`;
      const waiting = onPrefetchDoneRef.current;
      // 재생 단계에 이미 들어가 원래 주소로 재생을 시작했다면 연결하지 않는다(기다리는 중이면 연결한다).
      if (!waiting && (stageRef.current === "playing" || stageRef.current === "finished")) return;
      const blob = new Blob(chunks, { type: response.headers.get("content-type") || "video/mp4" });
      chunks.length = 0; // 조각 배열과 Blob이 잠시 이중으로 메모리를 차지하지 않게 바로 비운다.
      const url = URL.createObjectURL(blob);
      blobUrlRef.current = url;
      const video = videoRef.current;
      if (video && (!video.getAttribute("src") || waiting)) {
        video.src = url;
        video.load();
      }
      waiting?.();
    }

    const videoForStream = videoRef.current;
    const canStream =
      typeof window !== "undefined" &&
      typeof window.MediaSource !== "undefined" &&
      window.MediaSource.isTypeSupported(SURPRISE_ENDING_VIDEO_STREAM_TYPE);

    (canStream && videoForStream ? stream(videoForStream) : prefetch())
      .catch((error) => {
        // 중단(재생 시점에 아직 다 못 받음)이나 네트워크 오류여도 엔딩은 멈추지 않는다 -
        // 재생 단계에서 원래 주소로 불러온다.
        if (error?.name === "AbortError" || controller.signal.aborted) return;
        console.error("[SurpriseEndingVideo] 영상 미리 받기 실패:", error);
        const videoEl = videoRef.current;
        if (videoEl && !progress.done) videoEl.dataset.prefetch = `stopped:${progress.received}`;
        if (!streamingRef.current) return;
        streamingRef.current = false;
        preloadFailedRef.current = true;
        // 이미 재생 중에 받기가 끊겼다면 원래 주소(v3)로 바꿔 같은 위치부터 이어서 재생한다.
        if (videoEl && stageRef.current === "playing") {
          const resumeAt = videoEl.currentTime;
          videoEl.src = SURPRISE_ENDING_VIDEO_SRC;
          videoEl.addEventListener("loadedmetadata", () => (videoEl.currentTime = resumeAt), { once: true });
          videoEl.load();
          void videoEl.play().catch(() => setNeedsManualStart(true));
        }
      });

    return () => {
      controller.abort();
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    };
  }, [armed]);
  /** onPlaying이 한 번이라도 발생하면 true - 그 뒤로는 onCanPlay 등에서 다시
   * play()를 호출해 처음부터 재시작되는 일이 없게 막는 가드. */
  const hasStartedPlaybackRef = useRef(false);

  // "See you in 2027 ✦" 제목이 viewport 세로 중심 부근에 들어오는지 스크롤/리사이즈
  // 때마다 확인한다(useAutoScroll이 같은 조건으로 자동 스크롤을 멈추는 것과는
  // 독립적으로 동작한다 - 자동 스크롤이 비활성화된 경우나 사용자가 직접 스크롤해서
  // 도달한 경우에도 똑같이 동작해야 하기 때문이다).
  //
  // armed가 true가 되기 전(= Intro/사진 몽타주가 끝나기 전, 마운트 직후 포함)에는
  // 이 확인 자체를 절대 시작하지 않는다. 예전에는 마운트되자마자 한 번 즉시
  // 확인했는데, 그것이 "/surprise 진입 자체가 영상 시작 조건"이 되어버리는
  // 원인이었다 - 브라우저/라우터가 이전 스크롤 위치를 복원해 "See you in 2027 ✦"가
  // 이미 화면 중심 부근에 있는 상태로 마운트되면, Intro/몽타주를 건너뛰고 영상이
  // 곧바로 재생돼버렸다.
  useEffect(() => {
    if (!armed || hasTriggeredRef.current) return;

    let rafId: number | null = null;

    function checkCenter() {
      rafId = null;
      if (hasTriggeredRef.current) return;
      const el = finalMessageRef.current;
      if (el && isNearViewportCenter(el)) {
        hasTriggeredRef.current = true;
        window.removeEventListener("scroll", handleScroll);
        window.removeEventListener("resize", handleScroll);
        setStage("holding");
      }
    }

    // 성능: 자동 스크롤 중에는 scroll 이벤트가 매 프레임 오므로, 문구가 화면 안에 있을 때만 위치를 잰다
    // (화면 밖이면 중심 부근일 수 없다 - 조건은 그대로). 매 프레임 강제 레이아웃을 피한다.
    const target = finalMessageRef.current;
    let targetVisible = !target || typeof IntersectionObserver === "undefined";
    const observer =
      target && !targetVisible
        ? new IntersectionObserver(([entry]) => {
            targetVisible = entry.isIntersecting;
            if (targetVisible) handleScroll();
          })
        : null;
    if (target && observer) observer.observe(target);

    function handleScroll() {
      if (rafId !== null || !targetVisible) return;
      rafId = requestAnimationFrame(checkCenter);
    }

    // armed가 막 true로 바뀐 시점에 이미 중심 부근일 수도 있으니 한 번 확인한다
    // (이 시점은 Intro/몽타주가 실제로 끝난 뒤라, 마운트 직후의 복원된 스크롤
    // 위치 때문에 잘못 트리거되는 문제와는 다르다).
    checkCenter();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll);

    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armed]);

  // "holding" 상태로 잠깐(약 0.5초) 기존 화면을 더 보여준 뒤 영상 재생 단계로 넘어간다.
  // 모션 줄이기가 아니면 그 사이 메시지 별들이 화면 가운데로 모여 영상 화면이 되는 전환을 보여준다
  // (재생 조건은 그대로이고, 재생 시작만 전환 길이만큼 늦어진다).
  useEffect(() => {
    if (stage !== "holding") return;
    const withConvergence = !prefersReducedMotion;
    const timer = window.setTimeout(
      () => setStage("playing"),
      withConvergence ? HOLD_BEFORE_VIDEO_MS + CONVERGENCE_TOTAL_MS : HOLD_BEFORE_VIDEO_MS
    );
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  // 재생 단계에서 일정 시간 안에 재생이 시작되지 않으면 수동 재생 버튼을 함께 띄운다.
  useEffect(() => {
    if (stage !== "playing") return;
    const timer = window.setTimeout(() => {
      if (!hasStartedPlaybackRef.current) setNeedsManualStart(true);
    }, PLAYBACK_WATCHDOG_MS);
    return () => window.clearTimeout(timer);
  }, [stage]);

  /** 소리 포함 → 실패 시 muted 순서로 자동재생을 시도한다. 이미 재생이 시작됐다면
   * (hasStartedPlaybackRef) 아무 것도 하지 않는다 - 처음부터 다시 재생되는 것을
   * 막기 위함이다. */
  async function attemptAutoplay(video: HTMLVideoElement) {
    if (hasStartedPlaybackRef.current) return;

    try {
      video.muted = false;
      await video.play();
      return; // 성공하면 onPlaying이 곧 따라와서 나머지 상태를 정리한다.
    } catch (error) {
      console.error("[SurpriseEndingVideo] 소리 포함 자동재생 실패:", error);
    }

    if (hasStartedPlaybackRef.current) return;

    try {
      video.muted = true;
      await video.play();
      return; // 무음으로 재생 시작 - 이후 다시 unmute를 시도하지 않는다.
    } catch (error) {
      console.error("[SurpriseEndingVideo] muted 자동재생도 실패:", error);
    }

    if (hasStartedPlaybackRef.current) return;
    setNeedsManualStart(true);
  }

  // 영상 재생 단계로 들어서는 순간: BGM을 서서히 끄고, 자동재생을 시도한다.
  // 버튼을 먼저 보여주지 않는다 - 자동재생을 항상 먼저 시도하고, 그게(소리
  // 포함/muted 둘 다) 실패했을 때만 버튼을 띄운다.
  useEffect(() => {
    if (stage !== "playing") return;

    fadeOutAndStop(BGM_FADE_MS);

    const video = videoRef.current;
    if (!video) return;
    video.volume = DEFAULT_ENDING_VOLUME;

    // 1) MediaSource로 받고 있으면(다 받았든 아직 받는 중이든) 받은 데까지 바로 재생한다. 미리 받기가
    //    끝나 Blob이 연결돼 있어도 그대로 재생한다. 둘 다 새 요청이 없다.
    const hasBlob = Boolean(blobUrlRef.current) && video.src === blobUrlRef.current;
    if ((streamingRef.current || hasBlob) && !preloadFailedRef.current) {
      void attemptAutoplay(video);
      return;
    }

    /** 원래 주소로 불러와 재생한다. 진행 중인 미리 받기는 중단한다 - 두 요청이 같은 영상을 동시에
     * 받지 않게 한다. 영상은 오래 캐시되는 파일이라(public/_headers) 미리 받은 앞부분은 브라우저가
     * 캐시에서 이어 쓰고 나머지만 받는다. faststart라 앞부분만 있으면 바로 시작된다. */
    function playFromNetwork(v: HTMLVideoElement) {
      onPrefetchDoneRef.current = null;
      streamingRef.current = false;
      preloadAbortRef.current?.abort();
      preloadFailedRef.current = false;
      setNeedsManualStart(false);
      v.src = SURPRISE_ENDING_VIDEO_SRC;
      v.load();
      void attemptAutoplay(v);
    }

    // 2) 미리 받기가 곧 끝나면(오버레이가 나타나는 1초 안) 새로 받지 않고 기다렸다가 그 영상으로 시작한다.
    const progress = prefetchRef.current;
    const elapsed = (performance.now() - progress.startedAt) / 1000;
    const rate = elapsed > 0 ? progress.received / elapsed : 0;
    const remaining = progress.total - progress.received;
    const finishesSoon =
      !preloadFailedRef.current && !progress.done && progress.total > 0 && rate > 0 && remaining / rate <= PREFETCH_FINISH_WAIT_S;
    if (finishesSoon) {
      const fallback = window.setTimeout(() => playFromNetwork(video), PREFETCH_WAIT_MAX_MS);
      onPrefetchDoneRef.current = () => {
        window.clearTimeout(fallback);
        onPrefetchDoneRef.current = null;
        void attemptAutoplay(video);
      };
      return () => window.clearTimeout(fallback);
    }

    // 3) 아직 많이 남았거나 미리 받기에 오류가 났다면 원래 주소로 재생한다. 그래도 안 되면 기존처럼
    // [마지막 영상 보기] 버튼이 뜬다.
    playFromNetwork(video);
  }, [stage, fadeOutAndStop]);

  /** overlay가 나타난 시점엔 아직 영상이 충분히 로드되지 않아 play()가 조용히
   * 무시됐을 가능성에 대비해, 재생 가능해진 시점(canplay)에 한 번 더 시도한다.
   * 미리 받는 동안(playing 이전)의 canplay에서는 절대 재생하지 않는다.
   * hasStartedPlaybackRef 가드 덕분에 이미 재생 중이면 아무 일도 하지 않는다. */
  function handleCanPlay() {
    const video = videoRef.current;
    if (stageRef.current !== "playing") return;
    if (!video || hasStartedPlaybackRef.current || !video.paused) return;
    void attemptAutoplay(video);
  }

  /** 실제로 재생이 시작된 순간(가장 신뢰할 수 있는 신호) - 이후로는 재생 시도를
   * 전부 멈추고 fallback 버튼을 확실히 치운다. */
  function handlePlaying() {
    hasStartedPlaybackRef.current = true;
    setNeedsManualStart(false);
    setPlayingMuted(Boolean(videoRef.current?.muted));
  }

  /** 무음 자동재생 중 [소리 켜기] - 클릭(사용자 동작) 안에서 소리를 켜므로 브라우저가 허용한다. */
  function handleUnmute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    if (video.volume === 0) video.volume = DEFAULT_ENDING_VOLUME;
    setPlayingMuted(false);
    if (video.paused) void video.play().catch(() => setNeedsManualStart(true));
  }

  function handleVideoError() {
    // src가 아직 연결되지 않은 빈 video에서는 오류가 나지 않지만, 혹시 모를 경우를 대비해 무시한다.
    if (!videoRef.current?.getAttribute("src")) return;
    console.error("[SurpriseEndingVideo] 영상 로드/재생 오류:", videoRef.current?.error);
    // 미리 받는 중의 오류는 엔딩 연출을 멈추지 않는다 - 기억해뒀다가 재생 단계에서 다시 불러온다.
    if (stageRef.current !== "playing") {
      preloadFailedRef.current = true;
      streamingRef.current = false;
      preloadAbortRef.current?.abort();
      return;
    }
    if (!hasStartedPlaybackRef.current) setNeedsManualStart(true);
  }

  async function handleManualStart() {
    const video = videoRef.current;
    if (!video) return;
    // 클릭이라는 사용자 제스처 안에서 직접 호출해야 소리 포함 재생이 허용된다.
    video.muted = false;
    setPlayingMuted(false);
    try {
      await video.play();
    } catch (error) {
      console.error("[SurpriseEndingVideo] 수동 재생도 실패:", error);
    }
  }

  function handleEnded() {
    // 검은 화면/문구로 전환하지 않는다 - 오버레이가 천천히 fade-out되고, 그 아래 계속
    // 있던 /surprise 페이지(같은 스크롤 위치의 "See you in 2027 ✦" 화면)가
    // 그대로 다시 보인다. finished 이후에는 다시 트리거되지 않는다(hasTriggeredRef).
    setStage("finished");
  }

  useEffect(() => {
    if (stage !== "playing") return;
    let timer = window.setTimeout(() => setControlsIdle(true), CONTROLS_IDLE_MS);
    const wake = () => {
      setControlsIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setControlsIdle(true), CONTROLS_IDLE_MS);
    };
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
    };
  }, [stage]);

  // 끝난 뒤 오버레이가 완전히 사라지면 영상은 다시 재생되지 않으므로(hasTriggeredRef), 받아 둔 영상 데이터(약 9MB)와
  // Blob 주소를 바로 놓아준다 - 이어서 연말 결산 영상(YouTube)이 열릴 때 모바일 메모리 여유를 남긴다.
  useEffect(() => {
    if (!exitDone) return;
    const video = videoRef.current;
    if (video) {
      video.removeAttribute("src");
      video.load();
    }
    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    blobUrlRef.current = null;
  }, [exitDone]);

  // 오버레이는 처음부터 마운트돼 있지만(영상 미리 받기), 보이는 건 기존과 같은 구간뿐이다:
  // playing에서 1.2초 fade-in, finished에서 1.8초 fade-out 후 다시 완전히 숨긴다.
  const overlayVisible = stage === "playing" || (stage === "finished" && !exitDone);

  return (
    <>
    {showConvergence && <EndingStarConvergence onDone={() => setConvergenceDone(true)} />}
    <motion.div
      initial={{ opacity: 0 }}
      animate={
        stage === "playing"
          ? { opacity: 1, transition: { duration: prefersReducedMotion ? 0.3 : 1.2, ease: "easeOut" } }
          : stage === "finished"
            ? {
                opacity: 0,
                transition: { duration: prefersReducedMotion ? 0.3 : OVERLAY_EXIT_DURATION_S, ease: "easeInOut" },
              }
            : { opacity: 0, transition: { duration: 0 } }
      }
      onAnimationComplete={() => {
        if (stageRef.current === "finished") setExitDone(true);
      }}
      aria-hidden={!overlayVisible}
      // 숨겨진 동안에도 video는 계속 내려받는다(visibility는 로딩에 영향 없음).
      className={`fixed inset-0 z-[95] flex items-center justify-center bg-black/92 ${overlayVisible ? "" : "invisible"}`}
    >
      {/* src는 미리 받기(Blob) 또는 재생 단계에서 코드로 연결한다 - 그 전에 video가 따로
          네트워크에서 받지 않게 해 중복 다운로드를 막는다. */}
      <video
        ref={videoRef}
        playsInline
        preload="auto"
        onVolumeChange={(event) => {
          const video = event.currentTarget;
          setVolume(video.muted ? 0 : video.volume);
        }}
        onCanPlay={handleCanPlay}
        onPlaying={handlePlaying}
        onEnded={handleEnded}
        onError={handleVideoError}
        className="max-h-[100vh] max-w-full object-contain"
      />
      {stage === "playing" && !needsManualStart && (
        <div
          className={`absolute bottom-6 right-5 rounded-full bg-black/75 px-3 text-white transition-opacity duration-700 focus-within:opacity-100 ${
            controlsIdle && !volumeOpen ? "opacity-0" : "opacity-100"
          }`}
        >
          <button
            ref={volumeButtonRef}
            type="button"
            aria-expanded={volumeOpen}
            onClick={() => setVolumeOpen((open) => !open)}
            className="min-h-11 px-2 text-sm"
          >
            볼륨 {Math.round(volume * 100)}%
          </button>
          <AnimatePresence initial={false}>
            {volumeOpen && (
              <motion.div
                key="volume-slider"
                initial={{ width: 0, opacity: 0 }}
                animate={{ width: "auto", opacity: 1 }}
                exit={{ width: 0, opacity: 0 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.22 }}
                className="inline-flex overflow-hidden align-middle"
              >
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(volume * 100)}
                  aria-label="엔딩 영상 볼륨"
                  className="h-11 w-28 cursor-pointer accent-star"
                  onChange={(event) => {
                    const video = videoRef.current;
                    if (!video) return;
                    const nextVolume = event.currentTarget.valueAsNumber / 100;
                    video.volume = nextVolume;
                    video.muted = nextVolume === 0;
                    setVolume(nextVolume);
                  }}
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
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
      {playingMuted && stage === "playing" && !needsManualStart && (
        <button
          type="button"
          onClick={handleUnmute}
          className="absolute bottom-6 left-1/2 min-h-11 -translate-x-1/2 border border-white/30 bg-black/70 px-6 py-2 text-sm tracking-[0.15em] text-text transition-colors hover:border-star hover:text-star"
        >
          🔊 소리 켜기
        </button>
      )}
      {needsManualStart && stage === "playing" && (
        <button
          type="button"
          onClick={handleManualStart}
          className="absolute border border-white/30 bg-black/60 px-8 py-3 text-sm tracking-[0.2em] text-text transition-colors hover:border-star hover:text-star"
        >
          [ 마지막 영상 보기 ]
        </button>
      )}
    </motion.div>
    </>
  );
}
