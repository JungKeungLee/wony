"use client";

import { useCallback, useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { usePauseMusicWhile } from "@/context/MusicContext";
import { readStageMode } from "@/lib/stageMode";
import { resolveVideoThumbnail } from "@/lib/videoPlatform";
import type { VideoItem } from "@/lib/types";

/**
 * 방송 전용 SOOP 팝업 재생(무대 모드 ?stage=1 에서만).
 *
 * 사이트 안 iframe으로 SOOP을 재생하면 SOOP 로그인 쿠키(SameSite 미지정 = Lax)가 전달되지 않아 퀵뷰 혜택이
 * 적용되지 않고 15초 광고가 나온다(12/27 비교 검증: iframe A·B·C 광고 있음, 새 창 D 광고 없음).
 * 그래서 무대 모드에서는 SOOP 영상만 공식 플레이어(vod.sooplive.com/player/{id})를 최상위 팝업 창으로 연다 -
 * 같은 Chrome의 로그인 세션이 그대로 쓰인다. 팝업이 열려 있는 동안 사이트는 그 자리에 머물고(목록·감상 위치 유지)
 * BGM은 멈췄다가, 팝업을 닫으면 되돌린다. 팝업이 차단되면 안내와 함께 공식 사이트 열기·다시 시도를 준다.
 * YouTube와 일반 방문자는 기존 내부 재생 그대로다.
 */

const POPUP_NAME = "wony-soop-player";
/** 영상과 영상 사이·감상 종료 뒤 재생 창이 머무는 대기 화면(정적 파일 - 창은 그대로 두어 OBS 캡처가 끊기지 않는다). */
const STANDBY_PATH = "/soop-standby.html";

/** 공식 플레이어 주소 - 12/27 새 창 검증(D)과 같은 주소(.co.kr는 .com으로 넘어가므로 바로 .com). */
function soopPlayerUrl(videoId: string) {
  return `https://vod.sooplive.com/player/${encodeURIComponent(videoId)}`;
}

/** 무대 모드에서 이 영상을 팝업으로 재생해야 하는지 - 클릭 처리 중에 부른다(브라우저에서만). */
export function shouldUseSoopPopup(video: Pick<VideoItem, "platform">): boolean {
  return video.platform === "soop" && typeof window !== "undefined" && readStageMode();
}

/** 방송 화면 기준 팝업 크기·위치 - 지금 브라우저 창 한가운데, 16:9 영상이 크게 보이도록(1920×1080에서 약 1600×1000). */
function popupFeatures(): string {
  const aw = window.screen.availWidth || 1920;
  const ah = window.screen.availHeight || 1040;
  const width = Math.round(Math.min(aw * 0.86, 1680));
  const height = Math.round(Math.min(ah * 0.94, width * 0.5625 + 130));
  const baseLeft = typeof window.screenX === "number" ? window.screenX : 0;
  const baseTop = typeof window.screenY === "number" ? window.screenY : 0;
  const outerW = window.outerWidth || aw;
  const outerH = window.outerHeight || ah;
  const left = Math.max(0, Math.round(baseLeft + (outerW - width) / 2));
  const top = Math.max(0, Math.round(baseTop + (outerH - height) / 2));
  return `popup=yes,width=${width},height=${height},left=${left},top=${top}`;
}

/**
 * 재생 창은 사이트 전체에서 하나만 쓴다(VIDEO 목록·감상 화면·BEST CLIPS·시상식 공용).
 * - 처음 SOOP 영상: 클릭 처리 안에서 창을 연다(팝업 차단 회피).
 * - 다음·이전 SOOP 영상: 같은 창의 주소만 바꾼다(창 위치·크기·OBS 캡처 유지).
 * - YouTube로 넘어가거나 감상을 끝내면: 창은 닫지 않고 대기 화면으로 보낸다(SOOP 소리만 멈춤).
 * - owner: 안내 레이어를 띄울 화면 구분(같은 페이지의 다른 화면이 레이어를 겹쳐 띄우지 않게).
 */
export type SoopPopupStatus = "playing" | "standby" | "blocked";
export type SoopPopupState = { video: VideoItem; status: SoopPopupStatus; owner: string } | null;

let popupState: SoopPopupState = null;
let popupWin: Window | null = null;
let pollId: number | null = null;
const subscribers = new Set<() => void>();

function setPopupState(next: SoopPopupState) {
  popupState = next;
  if (next && next.status !== "blocked") {
    if (pollId === null) {
      // 사용자가 재생 창을 직접 닫으면 상태를 비우고 원래 화면으로 돌아온다.
      pollId = window.setInterval(() => {
        if (!popupWin || popupWin.closed) {
          popupWin = null;
          setPopupState(null);
        }
      }, 400);
    }
  } else if (pollId !== null) {
    window.clearInterval(pollId);
    pollId = null;
  }
  subscribers.forEach((fn) => fn());
}

// 팬사이트를 새로고침하거나 떠나면 이 페이지의 창 핸들이 사라진다. 그 전에 재생 창을 대기 화면으로 보내 두면
// (대기 화면이 창 이름을 다시 붙인다) 새 페이지에서도 같은 창을 이름으로 찾아 재사용한다. SOOP 소리도 함께 멈춘다.
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (popupWin && !popupWin.closed && popupState?.status === "playing") {
      try {
        popupWin.location.href = window.location.origin + STANDBY_PATH;
      } catch {
        /* 무시 */
      }
    }
  });
}

function popupAlive(): boolean {
  return Boolean(popupWin && !popupWin.closed);
}

/** 이 SOOP 영상을 재생 창에서 튼다. 창이 있으면 주소만 바꾸고, 없으면 연다(클릭·키 입력 처리 안에서 불러야 한다). */
export function soopPlay(video: VideoItem, owner: string) {
  const url = soopPlayerUrl(video.video_id);
  if (popupAlive()) {
    try {
      popupWin!.location.href = url;
      popupWin!.focus();
    } catch {
      /* 무시 */
    }
    setPopupState({ video, status: "playing", owner });
    return;
  }
  let win: Window | null = null;
  try {
    // 주소 없이 이름으로 연다 - 다른 페이지에서 이미 열어 둔 재생 창이 있으면 새로 만들지 않고 그 창을 돌려받는다.
    // opener 연결은 끊지 않는다: 끊으면 이 사이트가 그 창의 주소를 바꾸거나(다음 영상·대기 화면) 이름으로 다시
    // 찾을 수 없다. 창에 열리는 곳은 SOOP 공식 플레이어와 이 사이트의 대기 화면뿐이다.
    win = window.open("", POPUP_NAME, popupFeatures());
  } catch {
    win = null;
  }
  if (!win || win.closed) {
    popupWin = null;
    setPopupState({ video, status: "blocked", owner });
    return;
  }
  try {
    win.location.href = url;
  } catch {
    /* 무시 */
  }
  try {
    win.focus();
  } catch {
    /* 무시 */
  }
  popupWin = win;
  setPopupState({ video, status: "playing", owner });
}

/** SOOP 재생을 멈추고 창은 대기 화면으로 둔다(창이 없으면 상태만 비운다). */
export function soopStandby() {
  if (!popupState) return;
  if (!popupAlive()) {
    popupWin = null;
    setPopupState(null);
    return;
  }
  if (popupState.status === "standby") return;
  try {
    popupWin!.location.href = window.location.origin + STANDBY_PATH;
  } catch {
    // 대기 화면으로 보낼 수 없으면 SOOP 재생이 남지 않도록 창을 닫는다.
    soopClosePopup();
    return;
  }
  setPopupState({ ...popupState, status: "standby" });
  // 브라우저가 이 이동을 막았는지 확인한다 - 대기 화면(같은 사이트)이면 창 문서를 읽을 수 있고, 아직 SOOP이면 읽을 수
  // 없다. 막혔으면 SOOP 소리가 남지 않도록 창을 닫는다.
  // 대기 화면 로딩이 느릴 수 있으니 몇 번 나눠 확인하고, 끝까지 SOOP에 머물러 있을 때만 닫는다.
  const win = popupWin;
  const check = (attempt: number) => {
    if (popupWin !== win || popupState?.status !== "standby" || !win || win.closed) return;
    try {
      void win.document.title;
    } catch {
      if (attempt < 3) window.setTimeout(() => check(attempt + 1), 2500);
      else soopClosePopup();
    }
  };
  window.setTimeout(() => check(1), 3000);
}

/** 다른 화면(YouTube 재생 등)이 소리를 내기 전에 부른다 - 어느 화면이 연 것이든 SOOP 재생을 멈춘다(창은 대기 화면으로). */
export function soopStopPlayback() {
  if (popupState?.status === "playing") soopStandby();
  else if (popupState?.status === "blocked") setPopupState(null);
}

/** 재생 창을 닫는다. */
export function soopClosePopup() {
  try {
    popupWin?.close();
  } catch {
    /* 무시 */
  }
  popupWin = null;
  setPopupState(null);
}

export function soopFocusPopup() {
  try {
    popupWin?.focus();
  } catch {
    /* 무시 */
  }
}

/** 차단 안내를 닫는다(창 상태와 무관). */
export function soopDismissBlocked() {
  if (popupState?.status === "blocked") setPopupState(null);
}

function subscribe(fn: () => void) {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

export function useSoopPopupState(): SoopPopupState {
  return useSyncExternalStore(subscribe, () => popupState, () => null);
}

/**
 * 재생 창 상태 + (선택) 이 화면 전용 안내 레이어. BGM은 SOOP이 실제로 재생 중일 때만 멈춘다 - 대기 화면이면 되돌린다.
 * 영상 사이를 넘길 때는 상태가 playing → playing이라 BGM이 새지 않고, 감상 화면(모달)과 겹쳐도 MusicContext가
 * 멈춘 화면 수를 세므로 마지막 화면이 끝날 때만 되돌린다.
 */
export function useSoopPopupPlayer() {
  const owner = useId();
  const state = useSoopPopupState();
  usePauseMusicWhile(state?.owner === owner && state.status === "playing", { outMs: 700, inMs: 1400 });
  const open = useCallback((video: VideoItem) => soopPlay(video, owner), [owner]);
  // 이 화면을 떠나면(다른 페이지로 이동) 재생 중이던 SOOP은 대기 화면으로 - 창은 남기고 BGM은 되돌린다.
  useEffect(
    () => () => {
      if (popupState?.owner === owner && popupState.status === "playing") soopStandby();
    },
    [owner]
  );
  const mine = state && state.owner === owner && state.status !== "standby" ? state : null;
  const layer = (
    <SoopPopupLayer
      state={mine}
      onFocus={soopFocusPopup}
      onEnd={soopStandby}
      onClosePopup={soopClosePopup}
      onRetry={open}
      onDismiss={soopDismissBlocked}
    />
  );
  return { open, owner, state, layer };
}

function SoopPopupLayer({
  state,
  onFocus,
  onEnd,
  onClosePopup,
  onRetry,
  onDismiss,
}: {
  state: SoopPopupState;
  onFocus: () => void;
  onEnd: () => void;
  onClosePopup: () => void;
  onRetry: (video: VideoItem) => void;
  onDismiss: () => void;
}) {
  const [thumbError, setThumbError] = useState<string | null>(null);
  useEffect(() => {
    if (state?.status !== "blocked") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onDismiss();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, onDismiss]);

  if (typeof document === "undefined") return null;
  const video = state?.video;
  const thumbnail = video ? resolveVideoThumbnail(video) : null;
  const watchUrl = video ? soopPlayerUrl(video.video_id) : "";

  let body: ReactNode = null;
  if (state && video) {
    body =
      state.status === "playing" ? (
        <>
          <span className="font-display text-[11px] tracking-[0.45em] text-star/80">NOW PLAYING ON SOOP</span>
          <p className="break-keep font-serif-kr text-lg text-text sm:text-xl">{video.title}</p>
          <p className="break-keep text-sm leading-relaxed text-text-soft">
            SOOP 공식 플레이어 창에서 재생 중입니다.
            <br />
            재생을 끝내면 창은 대기 화면으로 남아 다음 영상에 다시 쓰입니다.
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onFocus}
              className="border border-star/50 px-6 py-3 text-sm tracking-[0.2em] text-star transition-colors hover:border-star hover:bg-star/10"
            >
              [ 재생 창 보기 ]
            </button>
            <button
              type="button"
              onClick={onEnd}
              className="border border-text-soft/40 px-6 py-3 text-sm tracking-[0.2em] text-text transition-colors hover:border-pink hover:text-pink"
            >
              [ 재생 끝내기 ]
            </button>
            <button
              type="button"
              onClick={onClosePopup}
              className="px-4 py-3 text-xs tracking-[0.2em] text-text-soft transition-colors hover:text-pink"
            >
              재생 창 닫기
            </button>
          </div>
        </>
      ) : (
        <>
          <span className="font-display text-[11px] tracking-[0.45em] text-pink/80">POPUP BLOCKED</span>
          <p className="break-keep font-serif-kr text-lg text-text sm:text-xl">팝업 창이 차단되었습니다</p>
          <p className="break-keep text-sm leading-relaxed text-text-soft">
            주소창 오른쪽의 팝업 차단 아이콘을 눌러 이 사이트의 팝업을 허용한 뒤
            <br className="hidden sm:block" /> 다시 시도해주세요. 공식 사이트에서 바로 볼 수도 있습니다.
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onRetry(video)}
              className="border border-star/50 px-6 py-3 text-sm tracking-[0.2em] text-star transition-colors hover:border-star hover:bg-star/10"
            >
              [ 다시 시도 ]
            </button>
            <a
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onDismiss}
              className="border border-text-soft/40 px-6 py-3 text-sm tracking-[0.2em] text-text transition-colors hover:border-star hover:text-star"
            >
              [ SOOP 공식 사이트에서 열기 ]
            </a>
            <button
              type="button"
              onClick={onDismiss}
              className="px-4 py-3 text-xs tracking-[0.2em] text-text-soft transition-colors hover:text-pink"
            >
              닫기
            </button>
          </div>
        </>
      );
  }

  return createPortal(
    <AnimatePresence>
      {state && video && (
        <motion.div
          key="soop-popup-layer"
          role="dialog"
          aria-modal="true"
          aria-label="SOOP 공식 플레이어 재생"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35 }}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/85 p-6 backdrop-blur-sm"
        >
          <div className="flex w-full max-w-xl flex-col items-center gap-4 border border-star/25 bg-bg-soft/90 px-8 py-10 text-center shadow-[0_40px_90px_-30px_rgba(0,0,0,1)]">
            {thumbnail && thumbError !== thumbnail && (
              // eslint-disable-next-line @next/next/no-img-element -- 외부 플랫폼 썸네일
              <img
                src={thumbnail}
                alt=""
                onError={() => setThumbError(thumbnail)}
                className="mb-2 aspect-video w-full max-w-md object-cover opacity-80 ring-1 ring-star/20"
              />
            )}
            {body}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
