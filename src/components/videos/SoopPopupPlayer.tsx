"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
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

type PopupState = { video: VideoItem; status: "playing" | "blocked" } | null;

/**
 * 팝업 재생 상태와, 화면에 띄울 안내 레이어를 돌려준다. open()은 반드시 클릭 처리 안에서 바로 불러야
 * 팝업 차단에 걸리지 않는다.
 * @param pauseMusic 이 레이어가 BGM을 멈출지 - 이미 BGM을 멈춘 화면(영상 모달) 위에서 열 때는 false.
 */
export function useSoopPopupPlayer({ pauseMusic = true }: { pauseMusic?: boolean } = {}) {
  const [state, setState] = useState<PopupState>(null);
  const winRef = useRef<Window | null>(null);

  const open = useCallback((video: VideoItem) => {
    const url = soopPlayerUrl(video.video_id);
    let win: Window | null = null;
    try {
      // 빈 창을 먼저 열어 opener를 끊은 뒤 공식 플레이어로 보낸다(창 핸들은 남겨 닫힘을 감지한다).
      win = window.open("about:blank", POPUP_NAME, popupFeatures());
    } catch {
      win = null;
    }
    if (!win || win.closed) {
      winRef.current = null;
      setState({ video, status: "blocked" });
      return;
    }
    try {
      win.opener = null;
    } catch {
      /* 무시 */
    }
    win.location.href = url;
    try {
      win.focus();
    } catch {
      /* 무시 */
    }
    winRef.current = win;
    setState({ video, status: "playing" });
  }, []);

  const dismiss = useCallback(() => {
    winRef.current = null;
    setState(null);
  }, []);

  const endPlayback = useCallback(() => {
    try {
      winRef.current?.close();
    } catch {
      /* 무시 */
    }
    winRef.current = null;
    setState(null);
  }, []);

  const focusPopup = useCallback(() => {
    try {
      winRef.current?.focus();
    } catch {
      /* 무시 */
    }
  }, []);

  // 팝업이 닫히면(사용자가 창을 닫음) 레이어를 걷고 원래 화면으로 돌아온다.
  useEffect(() => {
    if (state?.status !== "playing") return;
    const id = window.setInterval(() => {
      if (!winRef.current || winRef.current.closed) {
        winRef.current = null;
        setState(null);
      }
    }, 400);
    return () => window.clearInterval(id);
  }, [state]);

  usePauseMusicWhile(pauseMusic && state?.status === "playing", { outMs: 700, inMs: 1400 });

  const layer = (
    <SoopPopupLayer state={state} onFocus={focusPopup} onEnd={endPlayback} onRetry={open} onDismiss={dismiss} />
  );
  return { open, active: state !== null, layer };
}

function SoopPopupLayer({
  state,
  onFocus,
  onEnd,
  onRetry,
  onDismiss,
}: {
  state: PopupState;
  onFocus: () => void;
  onEnd: () => void;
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
            창을 닫으면 이 화면으로 돌아옵니다.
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
