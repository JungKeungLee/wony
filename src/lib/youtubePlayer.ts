"use client";

/**
 * YouTube IFrame Player API 불러오기(공용) - 히든 페이지 연말 결산 영상(YearEndVideo)과 첫 진입 인트로 영상(IntroVideo)이 같이 쓴다.
 * 스크립트는 처음 필요할 때 한 번만 받고, 같은 Promise를 나눠 쓴다.
 */
export type YTPlayer = {
  playVideo: () => void;
  seekTo: (s: number, allow: boolean) => void;
  destroy: () => void;
  getPlayerState?: () => number;
  unloadModule?: (name: string) => void;
};

/**
 * YouTube 자동 자막(CC)을 끈다 - 두 영상 모두 가사·자막이 화면에 이미 들어 있어 자동 자막이 겹쳐 보이기 때문.
 * 자막 모듈은 재생이 시작된 뒤 불러와지므로 재생 시작 시 부른다. 시청자는 CC 버튼으로 다시 켤 수 있다.
 */
export function hideAutoCaptions(player: YTPlayer) {
  try {
    player.unloadModule?.("captions");
  } catch {
    // 자막 모듈이 없으면 무시
  }
}
export type YTNamespace = {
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
export function loadYouTubeApi(): Promise<YTNamespace> {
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

/** 미리 부른다(연말 영상: 마지막 화면이 보일 때, 인트로: 첫 화면 진입 시) - YouTube 연결을 열고 플레이어 스크립트만 받아 둔다(영상·iframe은 만들지 않음). */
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
