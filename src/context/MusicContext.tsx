"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSitePathname } from "@/lib/useSitePathname";
import { DEFAULT_BGM_SRC, DEFAULT_BGM_VOLUME, SURPRISE_BGM_DEFAULT_VOLUME, SURPRISE_BGM_SRC } from "@/lib/constants";
import { useSiteMode } from "./SiteModeContext";
import { whenIntroPendingCleared } from "@/lib/introEntry";

const VOLUME_STORAGE_KEY = "wony-bgm-volume";
const PLAY_PREFERENCE_STORAGE_KEY = "wony-bgm-play-preference";
const CROSSFADE_MS = 1300;

type PlayPreference = "on" | "off" | null;
type Track = "default" | "surprise";

interface MusicContextValue {
  isPlaying: boolean;
  toggleMusic: () => void;
  /** 0~1 */
  volume: number;
  setVolume: (volume: number) => void;
  /** 영상 재생 등 다른 오디오가 필요한 순간에 BGM을 잠시 낮춘다. 사용자의 ON/OFF 선택은 건드리지 않는다. */
  /** fadeMs를 주면 그 시간에 걸쳐 소리를 0까지 낮춘 뒤 멈춘다(없으면 바로 멈춤 - 기존 동작). */
  pauseForOverlay: (fadeMs?: number) => void;
  /** pauseForOverlay로 낮췄던 BGM을 되돌린다. 그 사이 사용자가 명시적으로 OFF했다면 켜지 않는다.
   * fadeMs를 주면 0에서 사용자 볼륨까지 그 시간에 걸쳐 올린다. */
  resumeForOverlay: (fadeMs?: number) => void;
  /**
   * SURPRISE 엔딩처럼 연출상 볼륨을 살짝만 낮추고 싶을 때 쓴다. 사용자가 설정한
   * volume state/localStorage는 전혀 건드리지 않고, 실제 재생 중인 audio 엘리먼트의
   * 소리 크기만 그 값에 factor를 곱해 일시적으로 낮춘다.
   */
  duckVolume: (factor: number) => void;
  /** duckVolume으로 낮췄던 소리를 사용자의 실제 볼륨 설정값으로 되돌린다. */
  restoreVolume: () => void;
  /**
   * Intro의 WONY 앱 클릭처럼 명확한 사용자 인터랙션 시점에, 아직 재생 중이 아니라면
   * 재생을 시도한다(브라우저 autoplay 정책으로 막혀 있던 경우를 이 시점에 풀어준다).
   * 이미 재생 중이면 아무 것도 하지 않고, 사용자가 MUSIC OFF를 선택했다면 절대
   * 강제로 켜지 않는다.
   */
  ensurePlayback: () => void;
  /**
   * SURPRISE 마지막 엔딩 영상처럼 "이후 다시 켤 필요 없는" 순간 전용. durationMs에
   * 걸쳐 현재 재생 중인 BGM의 소리를 서서히 0까지 낮춘 뒤 멈춘다. 사용자의 volume
   * 설정(state/localStorage)은 건드리지 않으므로, 이후 다른 페이지에서는 원래
   * 볼륨으로 정상 재생된다.
   */
  fadeOutAndStop: (durationMs: number) => void;
}

const MusicContext = createContext<MusicContextValue | null>(null);

/** 사용자가 직접 정한 볼륨(저장값). 없으면 null - 이때는 트랙별 기본값(trackDefaultVolume)을 쓴다. */
function readStoredVolume(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    const parsed = raw === null ? NaN : Number(raw);
    if (Number.isNaN(parsed) || parsed < 0 || parsed > 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** 트랙별 기본 볼륨 - 일반 페이지 1%, 파이널 페이지 엔딩곡은 기존 9% 유지. */
function trackDefaultVolume(track: Track): number {
  return track === "surprise" ? SURPRISE_BGM_DEFAULT_VOLUME : DEFAULT_BGM_VOLUME;
}

function readPlayPreference(): PlayPreference {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(PLAY_PREFERENCE_STORAGE_KEY);
  return raw === "on" || raw === "off" ? raw : null;
}

function writePlayPreference(pref: "on" | "off") {
  try {
    window.localStorage.setItem(PLAY_PREFERENCE_STORAGE_KEY, pref);
  } catch {
    // 시크릿 모드 등 localStorage를 쓸 수 없는 환경에서도 재생/토글 자체는 계속 동작해야 한다.
  }
}

function trackForPathname(pathname: string | null): Track {
  return pathname === "/surprise" ? "surprise" : "default";
}

/** 끊김 없이 재생을 시작할 수 있다고 볼 수 있는 최소 readyState (HAVE_FUTURE_DATA). */
const READY_ENOUGH_STATE = 3;

/**
 * audio.src만 미리 지정해두고 실제로 재생 가능한 상태가 될 때까지 기다렸다가 play()를
 * 호출한다. 이미 충분히 로드돼 있으면(예: 이전에 재생 중이던 트랙) 곧바로 시도하고,
 * 아직 아무것도 불러오지 않은 상태(HAVE_NOTHING)라면 load()로 버퍼링을 깨운 뒤
 * canplay 이벤트를 기다린다. 성공/실패 여부는 onSettled로 알려주고, play() Promise가
 * 거부되면 원인을 콘솔에 남긴다(화면에는 노출하지 않는다).
 */
function playWhenReady(audio: HTMLAudioElement, onSettled: (success: boolean, error?: unknown) => void) {
  audio.muted = false;

  function attempt() {
    audio
      .play()
      .then(() => onSettled(true))
      .catch((error) => {
        console.error("[MusicContext] BGM 재생에 실패했습니다:", error);
        onSettled(false, error);
      });
  }

  if (audio.readyState >= READY_ENOUGH_STATE) {
    attempt();
    return;
  }

  function handleCanPlay() {
    audio.removeEventListener("canplay", handleCanPlay);
    attempt();
  }
  audio.addEventListener("canplay", handleCanPlay);
  if (audio.readyState === 0) {
    audio.load();
  }
}

export function MusicProvider({ children }: { children: ReactNode }) {
  const pathname = useSitePathname();
  const { isContributeMode } = useSiteMode();
  const [isPlaying, setIsPlaying] = useState(false);
  /** 사용자가 직접 정한 볼륨(null이면 트랙별 기본값). */
  const [userVolume, setUserVolume] = useState<number | null>(readStoredVolume);

  const defaultAudioRef = useRef<HTMLAudioElement | null>(null);
  const surpriseAudioRef = useRef<HTMLAudioElement | null>(null);
  /** 현재 페이지 기준으로 실제 소리를 내야 하는 트랙. pathname이 바뀔 때만 전환된다. */
  const activeTrackRef = useRef<Track>(trackForPathname(pathname));
  /** pauseForOverlay가 실제로 재생 중이던 것을 멈췄는지 기억해뒀다가 resumeForOverlay에서만 되돌린다. */
  const duckedRef = useRef(false);
  /** 지금 BGM을 멈춰 두고 있는 화면 수(영상 모달 + SOOP 재생 창 등). 겹쳐 있으면 마지막 화면이 끝날 때만 되돌린다. */
  const overlayHoldsRef = useRef(0);
  /** 마지막 화면이 끝난 뒤 되돌리기 예약 - 같은 순간 다른 화면이 이어받으면(모달 닫힘 → 재생 창 유지 등) 취소해 BGM이 잠깐 새지 않게 한다. */
  const overlayResumeTimerRef = useRef<number | null>(null);
  const isPlayingRef = useRef(isPlaying);
  const userVolumeRef = useRef(userVolume);
  const crossfadeFrameRef = useRef<number | null>(null);
  const endingFadeFrameRef = useRef<number | null>(null);
  /** 영상 감상용 BGM 페이드(pauseForOverlay/resumeForOverlay의 fadeMs) 진행 프레임. */
  const overlayFadeFrameRef = useRef<number | null>(null);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    userVolumeRef.current = userVolume;
  }, [userVolume]);

  /** 그 트랙이 실제로 내야 할 볼륨 - 사용자 설정이 있으면 그 값, 없으면 트랙별 기본값. */
  const volumeFor = useCallback((track: Track) => userVolume ?? trackDefaultVolume(track), [userVolume]);
  /** 비동기 콜백(재생 시작·페이드)용 - 항상 최신 사용자 설정 기준. */
  const targetVolume = useCallback((track: Track) => userVolumeRef.current ?? trackDefaultVolume(track), []);

  const getAudio = useCallback((track: Track) => {
    return track === "default" ? defaultAudioRef.current : surpriseAudioRef.current;
  }, []);

  const getActiveAudio = useCallback(() => {
    return getAudio(activeTrackRef.current);
  }, [getAudio]);

  const toggleMusic = useCallback(() => {
    // MUSIC ON/OFF UI 자체를 숨기지만, 혹시 모를 다른 경로의 호출까지 막아둔다.
    if (isContributeMode) return;
    setIsPlaying((prev) => {
      const next = !prev;
      const audio = getActiveAudio();
      if (audio) {
        if (next) {
          // currentTime을 건드리지 않으므로 pause했던 지점부터 이어서 재생된다.
          audio.volume = targetVolume(activeTrackRef.current);
          playWhenReady(audio, (success) => {
            if (success || readPlayPreference() === "off") return;
            // 클릭이라는 명확한 사용자 동작 직후인데도 막힌 드문 경우, 다음 상호작용
            // 때 한 번 더 시도해서 "MUSIC ON"인데 실제로는 무음인 상태로 고착되지 않게 한다.
            const events: Array<"click" | "touchstart" | "keydown"> = ["click", "touchstart", "keydown"];
            function retry() {
              if (readPlayPreference() === "off") {
                events.forEach((event) => window.removeEventListener(event, retry));
                return;
              }
              const current = getActiveAudio();
              if (!current) return;
              playWhenReady(current, (retrySuccess) => {
                if (retrySuccess) events.forEach((event) => window.removeEventListener(event, retry));
              });
            }
            events.forEach((event) => window.addEventListener(event, retry));
          });
        } else {
          audio.pause();
        }
      }
      // MUSIC ON/OFF는 사용자의 명시적인 선택이므로 항상 저장해서, 다음 방문 때도 그 선택을 따른다.
      writePlayPreference(next ? "on" : "off");
      return next;
    });
  }, [getActiveAudio, isContributeMode, targetVolume]);

  const setVolume = useCallback((next: number) => {
    const clamped = Math.min(1, Math.max(0, next));
    setUserVolume(clamped);
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // 시크릿 모드 등 localStorage를 쓸 수 없는 환경에서도 볼륨 조절 자체는 계속 동작해야 한다.
    }
  }, []);

  /** audio의 소리를 지금 값에서 to까지 durationMs에 걸쳐 바꾼다(진행 중인 영상용 페이드는 취소하고 새로 시작). */
  const rampOverlayVolume = useCallback((audio: HTMLAudioElement, to: number, durationMs: number, onDone?: () => void) => {
    if (overlayFadeFrameRef.current !== null) cancelAnimationFrame(overlayFadeFrameRef.current);
    const from = audio.volume;
    const startedAt = performance.now();
    function step(now: number) {
      const progress = Math.min(1, Math.max(0, (now - startedAt) / durationMs));
      audio.volume = Math.max(0, Math.min(1, from + (to - from) * progress));
      if (progress < 1) {
        overlayFadeFrameRef.current = requestAnimationFrame(step);
      } else {
        overlayFadeFrameRef.current = null;
        onDone?.();
      }
    }
    overlayFadeFrameRef.current = requestAnimationFrame(step);
  }, []);

  const cancelOverlayFade = useCallback(() => {
    if (overlayFadeFrameRef.current === null) return;
    cancelAnimationFrame(overlayFadeFrameRef.current);
    overlayFadeFrameRef.current = null;
  }, []);

  const pauseForOverlay = useCallback(
    (fadeMs = 0) => {
      overlayHoldsRef.current += 1;
      if (overlayResumeTimerRef.current !== null) {
        // 방금 끝난 화면을 다른 화면이 바로 이어받음 - 되돌리기를 취소하고 멈춘 상태를 그대로 이어간다.
        window.clearTimeout(overlayResumeTimerRef.current);
        overlayResumeTimerRef.current = null;
        return;
      }
      if (overlayHoldsRef.current > 1) return;
      cancelOverlayFade();
      const audio = getActiveAudio();
      if (audio && !audio.paused) {
        duckedRef.current = true;
        if (fadeMs > 0) {
          rampOverlayVolume(audio, 0, fadeMs, () => {
            audio.pause();
            setIsPlaying(false);
          });
        } else {
          audio.pause();
          setIsPlaying(false);
        }
      } else {
        duckedRef.current = false;
      }
    },
    [getActiveAudio, cancelOverlayFade, rampOverlayVolume]
  );

  const resumeNow = useCallback(
    (fadeMs = 0) => {
      if (!duckedRef.current) return;
      duckedRef.current = false;
      cancelOverlayFade();
      const audio = getActiveAudio();
      // 영상을 보는 동안 사용자가 직접 MUSIC OFF를 눌렀다면 그 선택을 우선한다
      // (페이드아웃이 끝나기 전에 OFF했다면 남은 소리도 바로 멈춘다).
      if (readPlayPreference() === "off") {
        audio?.pause();
        return;
      }
      if (!audio) return;
      if (!audio.paused) {
        // 페이드아웃 도중에 다시 돌아온 경우 - 멈추지 않고 원래 볼륨으로 되돌린다.
        if (fadeMs > 0) rampOverlayVolume(audio, targetVolume(activeTrackRef.current), fadeMs);
        else audio.volume = targetVolume(activeTrackRef.current);
        return;
      }
      audio.volume = fadeMs > 0 ? 0 : targetVolume(activeTrackRef.current);
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          if (fadeMs > 0) rampOverlayVolume(audio, targetVolume(activeTrackRef.current), fadeMs);
        })
        .catch(() => {
          // 재생이 거부되면 조용히 무시한다. 사용자가 MUSIC ON을 다시 누르면 된다.
          audio.volume = targetVolume(activeTrackRef.current);
        });
    },
    [getActiveAudio, cancelOverlayFade, rampOverlayVolume, targetVolume]
  );

  const resumeForOverlay = useCallback(
    (fadeMs = 0) => {
      if (overlayHoldsRef.current > 0) overlayHoldsRef.current -= 1;
      if (overlayHoldsRef.current > 0) return;
      if (overlayResumeTimerRef.current !== null) window.clearTimeout(overlayResumeTimerRef.current);
      overlayResumeTimerRef.current = window.setTimeout(() => {
        overlayResumeTimerRef.current = null;
        if (overlayHoldsRef.current === 0) resumeNow(fadeMs);
      }, 0);
    },
    [resumeNow]
  );

  const ensurePlayback = useCallback(() => {
    if (isContributeMode) return;
    if (readPlayPreference() === "off") return;
    const audio = getActiveAudio();
    if (!audio || !audio.paused) return;
    audio.volume = targetVolume(activeTrackRef.current);
    playWhenReady(audio, (success) => {
      if (success) {
        setIsPlaying(true);
        writePlayPreference("on");
      }
    });
  }, [getActiveAudio, isContributeMode, targetVolume]);

  const fadeOutAndStop = useCallback(
    (durationMs: number) => {
      const maybeAudio = getActiveAudio();
      if (!maybeAudio || maybeAudio.paused) return;
      const audio: HTMLAudioElement = maybeAudio;

      if (endingFadeFrameRef.current !== null) {
        cancelAnimationFrame(endingFadeFrameRef.current);
        endingFadeFrameRef.current = null;
      }

      const startVolume = audio.volume;
      const startedAt = performance.now();

      function step(now: number) {
        const progress = Math.min(1, Math.max(0, (now - startedAt) / durationMs));
        audio.volume = Math.max(0, startVolume * (1 - progress));
        if (progress < 1) {
          endingFadeFrameRef.current = requestAnimationFrame(step);
        } else {
          endingFadeFrameRef.current = null;
          audio.pause();
          setIsPlaying(false);
        }
      }

      endingFadeFrameRef.current = requestAnimationFrame(step);
    },
    [getActiveAudio]
  );

  const duckVolume = useCallback(
    (factor: number) => {
      const audio = getActiveAudio();
      if (audio) {
        audio.volume = Math.max(0, Math.min(1, volumeFor(activeTrackRef.current) * factor));
      }
    },
    [getActiveAudio, volumeFor]
  );

  const restoreVolume = useCallback(() => {
    const audio = getActiveAudio();
    if (audio) audio.volume = volumeFor(activeTrackRef.current);
  }, [getActiveAudio, volumeFor]);

  // volume은 HTML 속성이 아니라 <audio> 엘리먼트의 JS 프로퍼티라 JSX props로 선언할 수
  // 없다(TypeScript에도 타입이 없다). state가 바뀔 때마다(초기 마운트 포함) 여기서
  // 두 트랙 모두에 반영해, 어느 쪽이 활성화되든 항상 같은 사용자 볼륨을 쓰게 한다.
  useEffect(() => {
    if (defaultAudioRef.current) defaultAudioRef.current.volume = volumeFor("default");
    if (surpriseAudioRef.current) surpriseAudioRef.current.volume = volumeFor("surprise");
  }, [volumeFor]);

  // 페이지 진입 시 자동재생을 시도한다. 사용자가 이전에 명시적으로 MUSIC OFF를 선택했다면
  // 시도하지 않는다. 브라우저 정책으로 막히면(NotAllowedError 등) 에러를 노출하지 않고,
  // 첫 사용자 상호작용(click/touchstart/keydown) 때 다시 시도한 뒤 성공하면 리스너를 정리한다.
  // 최초 마운트 시점의 pathname에 해당하는 트랙만 재생을 시도한다.
  useEffect(() => {
    // contribute 모드에서는 BGM을 전혀 재생하지 않는다(자동재생 시도조차 하지 않음).
    if (isContributeMode) return;
    if (readPlayPreference() === "off") return;

    let isMounted = true;
    const audio = getActiveAudio();
    const events: Array<"click" | "touchstart" | "keydown"> = ["click", "touchstart", "keydown"];

    function detachRetryListeners() {
      events.forEach((event) => window.removeEventListener(event, retryOnInteraction));
    }

    function handlePlaySuccess() {
      if (!isMounted) return;
      detachRetryListeners();
      writePlayPreference("on");
      // 재생이 늦게 시작되는 사이 영상(인트로 등)이 열렸으면 바로 멈추고, 영상이 닫힐 때 되돌린다(resumeForOverlay).
      if (overlayHoldsRef.current > 0) {
        audio?.pause();
        duckedRef.current = true;
        setIsPlaying(false);
        return;
      }
      setIsPlaying(true);
    }

    function retryOnInteraction() {
      // 그 사이 사용자가 직접 MUSIC OFF를 눌렀다면 자동 재생 시도를 그만둔다.
      if (readPlayPreference() === "off") {
        detachRetryListeners();
        return;
      }
      // 영상이 열려 있는 동안의 클릭(예: 인트로 [▶ 인트로 보기])으로 BGM이 영상 위에 겹쳐 켜지지 않게 -
      // 지금은 켜지 않고, 영상이 닫힐 때(resumeForOverlay) 켜지도록 표시만 해 둔다.
      if (overlayHoldsRef.current > 0) {
        duckedRef.current = true;
        detachRetryListeners();
        return;
      }
      audio
        ?.play()
        .then(handlePlaySuccess)
        .catch(() => {
          // 이번에도 막히면 리스너를 유지해 다음 상호작용을 기다린다.
        });
    }

    function tryStart() {
      if (!isMounted) return;
      // 첫 방문 인트로(영상·별 인트로)가 먼저 열렸으면 지금은 켜지 않고, 화면이 닫힐 때(resumeForOverlay) 켜지게 표시만 한다 -
      // 영상이 뜨기 직전 BGM이 잠깐 울렸다가 꺼지지 않게. 그때 막히면 첫 상호작용 때 다시 시도한다.
      if (overlayHoldsRef.current > 0) {
        duckedRef.current = true;
        events.forEach((event) => window.addEventListener(event, retryOnInteraction));
        return;
      }
      audio
        ?.play()
        .then(handlePlaySuccess)
        .catch(() => {
          if (!isMounted) return;
          events.forEach((event) => window.addEventListener(event, retryOnInteraction));
        });
    }

    // 메인 첫 방문 덮개가 씌워져 있으면(인트로를 띄울지 정하는 중) 걷힌 뒤에 시도한다(src/lib/introEntry.ts).
    const cancelWait = whenIntroPendingCleared(tryStart);

    return () => {
      isMounted = false;
      cancelWait();
      detachRetryListeners();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // pathname이 일반 페이지 <-> /surprise 경계를 넘을 때만 트랙을 서서히 교차시킨다.
  // 같은 트랙 안에서의 페이지 이동(예: HOME -> TIMELINE)은 재생을 전혀 건드리지 않는다.
  // 효과는 pathname이 아니라 "트랙"이 바뀔 때만 다시 돈다 - pathname에 걸어 두면 교차 도중(1.3초) 같은
  // 트랙의 다른 메뉴로 이동할 때 정리 함수가 진행 중인 페이드를 취소해, 두 곡이 어중간한 음량으로 함께
  // 재생되거나 새 곡이 멈춘 채 남는 문제가 있었다(12/29 수정).
  const routeTrack = trackForPathname(pathname);
  useEffect(() => {
    const nextTrack = routeTrack;
    const prevTrack = activeTrackRef.current;
    if (nextTrack === prevTrack) return;
    // contribute 모드에서는 트랙 전환(페이드) 자체를 하지 않는다 - BGM을 전혀 재생하지
    // 않으므로 여기서 재생을 새로 시작시킬 이유가 없다.
    if (isContributeMode) {
      activeTrackRef.current = nextTrack;
      return;
    }

    activeTrackRef.current = nextTrack;

    if (crossfadeFrameRef.current !== null) {
      cancelAnimationFrame(crossfadeFrameRef.current);
      crossfadeFrameRef.current = null;
    }

    const from = getAudio(prevTrack);
    const to = getAudio(nextTrack);

    // MUSIC OFF 상태라면 재생 없이 조용히 트랙만 바꿔둔다. 다음에 사용자가 켜면
    // 그 시점의 activeTrackRef가 가리키는(=현재 페이지에 맞는) 트랙이 재생된다.
    if (!isPlayingRef.current || readPlayPreference() === "off") {
      from?.pause();
      return;
    }

    let cancelled = false;
    const retryEvents: Array<"click" | "touchstart" | "keydown"> = ["click", "touchstart", "keydown"];

    function detachRetryListeners() {
      retryEvents.forEach((event) => window.removeEventListener(event, retryOnInteraction));
    }

    // 이 트랙 전환이 여전히 유효한지(도중에 다른 페이지로 또 이동하거나, 그 사이
    // MUSIC OFF를 누르지 않았는지) 확인한다. play() 성공/재시도는 모두 비동기라
    // 결과가 돌아왔을 때 상황이 이미 바뀌어 있을 수 있다.
    function isStillRelevant() {
      return !cancelled && activeTrackRef.current === nextTrack && isPlayingRef.current && readPlayPreference() !== "off";
    }

    function runFade() {
      const toVolume = targetVolume(nextTrack);
      const fromStartVolume = from?.volume ?? 0;
      const startedAt = performance.now();

      function step(now: number) {
        // requestAnimationFrame의 now는 프레임 간격(보통 ~16ms) 단위로만 갱신되므로
        // 목표 시각을 살짝 넘는 값이 들어올 수 있다. Math.min/max로 반드시 [0,1] 범위로
        // 고정해야 volume에 범위 밖 값(RangeError)을 대입하지 않는다.
        const progress = Math.min(1, Math.max(0, (now - startedAt) / CROSSFADE_MS));
        if (from) from.volume = Math.min(1, Math.max(0, fromStartVolume * (1 - progress)));
        if (to) to.volume = Math.min(1, Math.max(0, toVolume * progress));

        if (progress < 1) {
          crossfadeFrameRef.current = requestAnimationFrame(step);
        } else {
          crossfadeFrameRef.current = null;
          from?.pause();
        }
      }

      crossfadeFrameRef.current = requestAnimationFrame(step);
    }

    function retryOnInteraction() {
      if (!isStillRelevant() || !to) {
        detachRetryListeners();
        return;
      }
      playWhenReady(to, (success) => {
        if (!isStillRelevant()) {
          if (success) to.pause();
          return;
        }
        if (success) {
          detachRetryListeners();
          runFade();
        }
        // 실패하면 리스너를 유지해 다음 상호작용을 기다린다(에러는 이미 콘솔에 기록됨).
      });
    }

    if (!to) {
      runFade();
    } else {
      // 새 트랙이 실제로 재생을 시작하기 전까지는 기존 트랙을 그대로 들려준다 -
      // 재생 시도가 실패했는데도 기존 트랙을 미리 줄여버리면 두 곡 모두 무음이 되는
      // 문제가 생기기 때문에, 성공을 확인한 뒤에야 페이드를 시작한다.
      to.volume = 0;
      playWhenReady(to, (success) => {
        if (!isStillRelevant()) {
          if (success) to.pause();
          return;
        }
        if (success) {
          runFade();
        } else {
          // 브라우저 autoplay 정책 등으로 막힌 경우, 첫 상호작용 때 다시 시도한다.
          // (이미 재생 중이던 이전 트랙은 계속 들리므로 무음 상태가 되지 않는다.)
          retryEvents.forEach((event) => window.addEventListener(event, retryOnInteraction));
        }
      });
    }

    return () => {
      cancelled = true;
      detachRetryListeners();
      if (crossfadeFrameRef.current !== null) {
        cancelAnimationFrame(crossfadeFrameRef.current);
        crossfadeFrameRef.current = null;
      }
    };
  }, [routeTrack, getAudio, isContributeMode, targetVolume]);

  /** 화면(음량 슬라이더)에 보이는 값 - 지금 페이지 트랙이 실제로 쓰는 볼륨. */
  const volume = volumeFor(routeTrack);

  const value = useMemo(
    () => ({
      isPlaying,
      toggleMusic,
      volume,
      setVolume,
      pauseForOverlay,
      resumeForOverlay,
      duckVolume,
      restoreVolume,
      ensurePlayback,
      fadeOutAndStop,
    }),
    [
      isPlaying,
      toggleMusic,
      volume,
      setVolume,
      pauseForOverlay,
      resumeForOverlay,
      duckVolume,
      restoreVolume,
      ensurePlayback,
      fadeOutAndStop,
    ]
  );

  return (
    <MusicContext.Provider value={value}>
      {children}
      <audio ref={defaultAudioRef} src={DEFAULT_BGM_SRC} loop />
      <audio ref={surpriseAudioRef} src={SURPRISE_BGM_SRC} loop />
    </MusicContext.Provider>
  );
}

export function useMusic() {
  const ctx = useContext(MusicContext);
  if (!ctx) {
    throw new Error("useMusic은 MusicProvider 내부에서만 사용할 수 있습니다.");
  }
  return ctx;
}

/**
 * active인 동안(영상 모달이 열려 있거나 영상을 재생하는 동안) BGM을 잠시 멈추고, 끝나면 되돌린다
 * (그 사이 사용자가 직접 MUSIC OFF를 눌렀다면 켜지 않는다 - resumeForOverlay 참고).
 */
export function usePauseMusicWhile(active: boolean, fade?: { outMs: number; inMs: number }) {
  const { pauseForOverlay, resumeForOverlay } = useMusic();
  const outMs = fade?.outMs ?? 0;
  const inMs = fade?.inMs ?? 0;
  useEffect(() => {
    if (!active) return;
    pauseForOverlay(outMs);
    return () => resumeForOverlay(inMs);
  }, [active, pauseForOverlay, resumeForOverlay, outMs, inMs]);
}
