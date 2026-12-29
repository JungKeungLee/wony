"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, animate, motion, useMotionValue } from "framer-motion";
import {
  getPlatformBadge,
  getVideoEmbedUrl,
  getVideoWatchUrl,
  getWatchButtonLabel,
  resolveVideoThumbnail,
} from "@/lib/videoPlatform";
import { getCategoryLabel } from "@/lib/videoCategory";
import { deleteVideo } from "@/lib/videos";
import { VIDEO_VOTING_ENABLED } from "@/lib/constants";
import { isLowPowerDevice } from "@/lib/lowPower";
import { useInstantMotion } from "@/lib/useInstantMotion";
import type { VideoItem } from "@/lib/types";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import VideoEditForm from "./VideoEditForm";
import VoteButton from "./VoteButton";
import { usePauseMusicWhile } from "@/context/MusicContext";
import { shouldUseSoopPopup, soopClosePopup, soopFocusPopup, type SoopPopupState } from "./SoopPopupPlayer";
import { useSiteMode } from "@/context/SiteModeContext";
import { SITE_EDIT_DELETE_ENABLED } from "@/lib/useIsAdmin";
import { useStarFieldCover } from "@/components/effects/StarField";

interface VideoModalProps {
  videos: VideoItem[];
  index: number | null;
  /** 누른 카드 스크린의 화면 위치 - 있으면 그 자리에서 시네마 스크린으로 커진다. */
  origin?: DOMRect | null;
  onClose: () => void;
  onNavigate: (index: number) => void;
  onDeleted: (id: string) => void;
  onUpdated: (updated: VideoItem) => void;
  /** 무대 모드 SOOP 팝업 재생 - 있으면 무대 모드에서 SOOP 영상은 화면 안 재생 대신 이 버튼으로 공식 플레이어 팝업을 연다. */
  onStagePopup?: (video: VideoItem) => void;
  /** 무대 모드 SOOP 재생 창 상태(감상 화면 스크린에 재생 중·차단 안내를 그린다). */
  soopState?: SoopPopupState;
  /** 닫기를 누른 그 순간(닫힘 연출 전) - 무대 모드 SOOP 재생 창을 사용자 입력 안에서 바로 멈추는 데 쓴다. */
  onCloseStart?: () => void;
}

/** 연출 타이밍(초). */
const ZOOM_S = 0.6;
/** 이전·다음: 화면이 꺼졌다가(SWITCH_S) 가운데 빛줄기에서 다음 영상 화면이 위아래로 열린다(OPEN_S). */
const SWITCH_S = 0.35;
const OPEN_S = 0.6;
const RETURN_S = 0.5;
const LIGHT_S = 1.1;
const EASE = [0.22, 1, 0.36, 1] as const;
const SWIPE_MIN_PX = 50;
/** 영상 감상 중 BGM - 열 때 서서히 줄여 멈추고, 닫을 때 0에서 원래 볼륨까지 서서히 올린다. */
const BGM_FADE = { outMs: 900, inMs: 1400 };

function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * 전체화면 상태. native = Fullscreen API로 스크린(베젤 포함) 요소만 화면 가득, css = API를 못 쓰는
 * 환경(아이폰 Safari 등)에서 상영관을 화면 가득 채우는 대체 방식(정보·여백을 숨기고 스크린만 키운다).
 */
type FsMode = "none" | "native" | "css";
type WebkitDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type WebkitEl = HTMLElement & { webkitRequestFullscreen?: () => void };

function currentFullscreenElement(): Element | null {
  const d = document as WebkitDoc;
  return document.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}

/** 16:9 스크린 크기 - 아래 정보 영역 자리를 남기고 화면 안에 들어오게 한다(전체화면 대체 방식이면 화면 가득). */
function fitScreen(full = false) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (full) {
    // 세로 스크롤바 폭을 빼야 가로 스크롤이 생기지 않는다.
    const cw = Math.min(vw, document.documentElement.clientWidth || vw);
    const w = Math.max(240, Math.min(cw - 12, ((vh - 12) * 16) / 9));
    return { width: Math.round(w), height: Math.round((w * 9) / 16) };
  }
  const mobile = vw < 640;
  const maxW = Math.min(vw - (mobile ? 24 : 168), 1120);
  const maxH = vh < 520 ? vh * 0.7 : vh - (mobile ? 300 : 290);
  const width = Math.max(240, Math.min(maxW, (maxH * 16) / 9));
  return { width: Math.round(width), height: Math.round((width * 9) / 16) };
}

/** 목록에서 이 영상의 카드 스크린이 지금 화면에 보이면 그 위치(닫을 때 돌아갈 자리). */
function findVisibleCardScreen(id: string): DOMRect | null {
  const els = document.querySelectorAll(`[data-video-id="${CSS.escape(id)}"] [data-video-screen]`);
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.bottom > 0 && r.top < window.innerHeight) return r;
  }
  return null;
}

/**
 * 시네마 스크린 감상 - 주변이 어두워지고 누른 카드가 상영관 스크린처럼 화면 가운데로 커지면, 스크린
 * 뒤로 그 영상 썸네일 색의 빛(앰비언트 조명)이 번지고 영상이 포스터 위로 떠오른다. BGM은 열 때
 * 서서히 멈추고 닫을 때 서서히 돌아온다. 이전·다음은 화면이 꺼졌다가 가운데 빛줄기에서 다음 영상이
 * 열리고, 닫으면 스크린이 목록의 카드 자리로 돌아간다. 재생은 기존처럼 플레이어에서 직접 시작한다
 * (자동재생 없음). 모션 줄이기면 효과 없이 바로 보여준다.
 */
export default function VideoModal({ videos, index, origin = null, onClose, onNavigate, onDeleted, onUpdated, onStagePopup, soopState = null, onCloseStart }: VideoModalProps) {
  const video = index !== null ? videos[index] : null;
  const open = video !== null && index !== null;
  const instant = useInstantMotion();
  const [lowPower] = useState(() => typeof window !== "undefined" && isLowPowerDevice());

  const { isContributeMode } = useSiteMode();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [editingVideo, setEditingVideo] = useState<VideoItem | null>(null);
  const [closing, setClosing] = useState<{ target: DOMRect | null } | null>(null);
  // 불투명한 전체 화면이 덮는 동안 뒤의 배경 별 캔버스 그리기를 멈춘다(보이지 않는 매 프레임 그리기 제거).
  useStarFieldCover(open && !closing);
  const [direction, setDirection] = useState(1);
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const [fsMode, setFsMode] = useState<FsMode>("none");
  /** 전체화면으로 띄울 스크린 요소(ScreenStage가 알려준다). */
  const fsTargetRef = useRef<HTMLDivElement | null>(null);
  /** 브라우저가 Esc로 전체화면을 막 끈 시각 - 같은 Esc가 상영관까지 닫지 않게 한다. */
  const fsExitAtRef = useRef(0);

  // 닫히면 전체화면 상태도 처음으로.
  if (!open && fsMode !== "none") setFsMode("none");

  function enterFullscreen() {
    const el = fsTargetRef.current as WebkitEl | null;
    if (!el) return;
    if (typeof el.requestFullscreen === "function" && document.fullscreenEnabled) {
      el.requestFullscreen().then(
        () => setFsMode("native"),
        () => setFsMode("css")
      );
      return;
    }
    if (typeof el.webkitRequestFullscreen === "function") {
      try {
        el.webkitRequestFullscreen();
        setFsMode("native");
        // 아이폰처럼 함수는 있어도 실제로 안 되는 경우 대체 방식으로.
        window.setTimeout(() => {
          if (!currentFullscreenElement()) setFsMode((m) => (m === "native" ? "css" : m));
        }, 400);
        return;
      } catch {
        // 아래 대체 방식
      }
    }
    setFsMode("css");
  }

  function exitFullscreen() {
    if (currentFullscreenElement()) {
      const d = document as WebkitDoc;
      if (typeof document.exitFullscreen === "function") void document.exitFullscreen().catch(() => {});
      else d.webkitExitFullscreen?.();
    }
    setFsMode("none");
  }

  useEffect(() => {
    if (!open) return;
    const onChange = () => {
      if (currentFullscreenElement()) return;
      fsExitAtRef.current = performance.now();
      setFsMode((m) => (m === "native" ? "none" : m));
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, [open]);

  // 영상을 보는 동안 BGM을 서서히 멈추고, 닫기 시작하면 (그 사이 사용자가 직접 MUSIC OFF를 누르지
  // 않은 이상) 서서히 되돌린다. 이전/다음으로 넘어갈 때는 계속 열려 있는 상태라 다시 실행되지 않는다.
  usePauseMusicWhile(open && !closing, BGM_FADE);

  function finishClose() {
    setClosing(null);
    onClose();
  }

  function closeModal() {
    if (!video || closing) return;
    onCloseStart?.();
    setConfirmOpen(false);
    setDeleteError("");
    if (fsMode !== "none") exitFullscreen();
    if (instant) {
      onClose();
      return;
    }
    setClosing({ target: findVisibleCardScreen(video.id) });
  }

  function navigate(step: 1 | -1) {
    if (index === null || closing) return;
    setConfirmOpen(false);
    setDeleteError("");
    setEditingVideo(null);
    setDirection(step);
    onNavigate((index + step + videos.length) % videos.length);
  }

  function handleSaved(updated: VideoItem) {
    setEditingVideo(null);
    onUpdated(updated);
  }

  async function handleConfirmDelete() {
    if (!video) return;
    setIsDeleting(true);
    setDeleteError("");
    try {
      await deleteVideo(video.id);
      setConfirmOpen(false);
      setIsDeleting(false);
      onDeleted(video.id);
    } catch {
      setConfirmOpen(false);
      setIsDeleting(false);
      setDeleteError("영상을 삭제하지 못했습니다.");
    }
  }

  useEffect(() => {
    if (video === null) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(e: KeyboardEvent) {
      if (index === null) return;
      // 입력창·편집 영역을 쓰는 중이거나 한글 조합 중이면 F·화살표 단축키를 쓰지 않는다(Esc는 유지).
      const t = e.target as HTMLElement | null;
      const typing =
        e.isComposing ||
        (t !== null && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)));
      if (typing && e.key !== "Escape") return;
      if (e.key === "Escape") {
        // 전체화면 중의 Esc는 전체화면만 끈다(브라우저가 이미 끈 직후의 같은 Esc도 무시).
        if (fsMode !== "none" || currentFullscreenElement() || performance.now() - fsExitAtRef.current < 400) {
          e.preventDefault();
          exitFullscreen();
          return;
        }
        closeModal();
      }
      if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
        if (fsMode === "none") enterFullscreen();
        else exitFullscreen();
      }
      if (e.key === "ArrowLeft") navigate(-1);
      if (e.key === "ArrowRight") navigate(1);
    }
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video, index, videos.length, closing, fsMode]);

  const info = video && (
    <>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="border border-white/15 px-2 py-0.5 font-display text-[10px] tracking-[0.2em] text-text-soft">
          {getPlatformBadge(video.platform)}
        </span>
        <span className="border border-white/15 px-2 py-0.5 text-[10px] tracking-[0.15em] text-text-soft">
          {getCategoryLabel(video.category)}
        </span>
        {video.best_rank !== null && (
          <span className="border border-star/40 px-2 py-0.5 text-[10px] tracking-[0.1em] text-star">
            ⭐ 2026 BEST #{video.best_rank}
          </span>
        )}
        {video.platform === "soop" && (
          <a
            href={getVideoWatchUrl(video.platform, video.video_id)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 border border-star/35 px-2.5 py-0.5 text-[10px] tracking-[0.15em] text-star/85 transition-colors hover:border-star hover:text-star"
          >
            SOOP에서 보기 <span aria-hidden>↗</span>
          </a>
        )}
      </div>
      <h3 className="mt-3 max-w-2xl break-keep text-center font-serif-kr text-lg leading-snug text-text sm:text-xl">
        {video.title}
      </h3>
      <p className="mt-1 font-display text-[11px] tracking-[0.25em] text-text-soft/60">{formatDate(video.created_at)}</p>

      {VIDEO_VOTING_ENABLED && (
        <div className="mt-4">
          <VoteButton videoId={video.id} />
        </div>
      )}

      {deleteError && <p className="mt-2 text-xs text-pink">{deleteError}</p>}

      {/* VIDEO는 운영자가 관리하는 구조라, contribute(고객) 모드에서는
          수정/삭제 버튼 자체를 보여주지 않는다 - 고객은 조회/재생/투표만 한다.
          사이트 안 수정/삭제는 꺼 두었다(관리자는 Supabase 대시보드에서) - SITE_EDIT_DELETE_ENABLED 참고. */}
      {SITE_EDIT_DELETE_ENABLED && !isContributeMode && (
        <div className="mt-4 flex justify-center gap-3 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => setEditingVideo(video)}
            className="border border-white/15 px-4 py-1.5 text-[11px] tracking-[0.15em] text-text-soft transition-colors hover:border-star hover:text-star"
          >
            영상 수정
          </button>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="border border-pink/30 px-4 py-1.5 text-[11px] tracking-[0.15em] text-pink/80 transition-colors hover:border-pink hover:text-pink"
          >
            영상 삭제
          </button>
        </div>
      )}
    </>
  );

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            key="video-theater"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: closing ? 0 : 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: instant ? 0 : closing ? RETURN_S : 0.45, ease: "easeInOut" }}
            className="fixed inset-0 z-50 bg-[#030305]/[0.99]"
          />
        )}
      </AnimatePresence>

      {open && (
        <>
          {/* 상영관 - 빈 곳을 누르면 닫힌다. 화면이 낮으면(가로 모바일 등) 세로로 스크롤된다. */}
          <div
            role="dialog"
            aria-modal="true"
            aria-label={video.title}
            onClick={closeModal}
            onTouchStart={(e) => {
              const t = e.touches[0];
              touchRef.current = t ? { x: t.clientX, y: t.clientY } : null;
            }}
            onTouchEnd={(e) => {
              const start = touchRef.current;
              const t = e.changedTouches[0];
              touchRef.current = null;
              if (!start || !t || videos.length < 2) return;
              const dx = t.clientX - start.x;
              const dy = t.clientY - start.y;
              if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dy) > Math.abs(dx)) return;
              navigate(dx < 0 ? 1 : -1);
            }}
            className={`fixed inset-0 z-50 overscroll-contain ${fsMode === "css" ? "overflow-hidden" : "overflow-y-auto"}`}
          >
            <div
              className={`flex min-h-full flex-col items-center justify-center ${fsMode === "css" ? "p-0" : "px-3 py-16 sm:py-14"}`}
            >
              <AnimatePresence mode="wait" initial={false} custom={direction}>
                <ScreenStage
                  key={video.id}
                  video={video}
                  origin={origin}
                  closing={closing}
                  onClosed={finishClose}
                  instant={instant}
                  lowPower={lowPower}
                  direction={direction}
                  info={info}
                  cssFullscreen={fsMode === "css"}
                  onStagePopup={onStagePopup}
                  soopState={soopState}
                  onScreenEl={(el) => {
                    fsTargetRef.current = el;
                  }}
                />
              </AnimatePresence>
            </div>
          </div>

          {/* 조작 버튼 - 스크롤 영역 위에 고정 */}
          <div className="pointer-events-none fixed inset-0 z-[51]">
            <motion.button
              type="button"
              onClick={closeModal}
              aria-label="닫기"
              animate={{ opacity: closing ? 0 : 1 }}
              className="pointer-events-auto absolute right-3 top-3 flex h-11 w-11 items-center justify-center text-2xl text-text/70 transition-colors hover:text-pink sm:right-6 sm:top-6"
            >
              ✕
            </motion.button>

            {!closing && (
              <button
                type="button"
                onClick={fsMode === "none" ? enterFullscreen : exitFullscreen}
                aria-label={fsMode === "none" ? "전체화면으로 보기" : "전체화면 끝내기"}
                aria-pressed={fsMode !== "none"}
                className="pointer-events-auto absolute right-14 top-3 flex h-11 items-center gap-1.5 px-2 text-text/65 transition-colors hover:text-star sm:right-20 sm:top-6"
              >
                <span aria-hidden className="text-lg leading-none">{fsMode === "none" ? "⛶" : "⤡"}</span>
                <span className="hidden text-[11px] tracking-[0.15em] sm:inline">
                  {fsMode === "none" ? "전체화면" : "전체화면 끝내기"}
                </span>
              </button>
            )}

            {videos.length > 1 && !closing && (
              <>
                <button
                  type="button"
                  onClick={() => navigate(-1)}
                  aria-label="이전 영상"
                  className="pointer-events-auto absolute left-0 top-1/2 flex h-12 w-9 -translate-y-1/2 items-center justify-center text-3xl text-text/45 transition-colors hover:text-star sm:left-6 sm:w-12 sm:text-text/60"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() => navigate(1)}
                  aria-label="다음 영상"
                  className="pointer-events-auto absolute right-0 top-1/2 flex h-12 w-9 -translate-y-1/2 items-center justify-center text-3xl text-text/45 transition-colors hover:text-star sm:right-6 sm:w-12 sm:text-text/60"
                >
                  ›
                </button>
              </>
            )}

            {videos.length > 1 && (
              <motion.span
                animate={{ opacity: closing ? 0 : 1 }}
                className="absolute bottom-4 left-1/2 -translate-x-1/2 font-display text-[11px] tracking-[0.3em] text-text-soft/70"
              >
                {index + 1} / {videos.length}
              </motion.span>
            )}
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirmOpen}
        message="정말 이 영상을 삭제하시겠습니까?"
        isProcessing={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmOpen(false)}
      />

      <VideoEditForm video={editingVideo} onSaved={handleSaved} onClose={() => setEditingVideo(null)} />
    </>
  );
}

const stageVariants = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 28 }),
  center: { opacity: 1, x: 0 },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir * -28,
    filter: "brightness(0.2)",
    transition: { duration: SWITCH_S, ease: "easeIn" as const },
  }),
};

function ScreenStage({
  video,
  origin,
  closing,
  onClosed,
  instant,
  lowPower,
  direction,
  info,
  cssFullscreen,
  onStagePopup,
  soopState,
  onScreenEl,
}: {
  onStagePopup?: (video: VideoItem) => void;
  soopState: SoopPopupState;
  video: VideoItem;
  origin: DOMRect | null;
  closing: { target: DOMRect | null } | null;
  onClosed: () => void;
  instant: boolean;
  lowPower: boolean;
  direction: number;
  info: ReactNode;
  cssFullscreen: boolean;
  onScreenEl: (el: HTMLDivElement | null) => void;
}) {
  // 무대 모드 SOOP 영상(이전·다음으로 넘어온 경우 포함)은 화면 안 재생 대신 공식 플레이어 팝업 버튼을 보여준다.
  const [stagePopup] = useState(() => Boolean(onStagePopup) && shouldUseSoopPopup(video));
  const embedUrl = stagePopup ? null : getVideoEmbedUrl(video.platform, video.video_id);
  const thumbnail = resolveVideoThumbnail(video);
  const [hasThumbError, setHasThumbError] = useState(false);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  /** 스크린이 제자리를 잡았는지 - 그 뒤에 조명이 켜지고 플레이어를 붙인다. */
  const [settled, setSettled] = useState(false);
  const [playerLoaded, setPlayerLoaded] = useState(false);
  const screenRef = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(1);
  const zoomFrom = useRef(origin);
  // 처음 연 영상은 카드 자리에서 커지고, 이전·다음으로 바뀐 영상은 가운데 빛줄기에서 열린다.
  const [opensFromLine] = useState(() => !origin && !instant);

  useLayoutEffect(() => {
    const update = () => setBox(fitScreen(cssFullscreen));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [cssFullscreen]);

  useLayoutEffect(() => {
    if (!box || settled) return;
    const from = zoomFrom.current;
    const el = screenRef.current;
    if (instant || !from || !el) {
      setSettled(true);
      return;
    }
    zoomFrom.current = null;
    const r = el.getBoundingClientRect();
    x.set(from.left + from.width / 2 - (r.left + r.width / 2));
    y.set(from.top + from.height / 2 - (r.top + r.height / 2));
    scale.set(Math.max(0.05, Math.min(1, from.width / Math.max(1, r.width))));
    const opts = { duration: ZOOM_S, ease: EASE };
    animate(x, 0, opts);
    animate(y, 0, opts);
    void animate(scale, 1, opts).then(() => setSettled(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box]);

  // 닫기: 플레이어를 먼저 떼어 소리를 멈추고, 포스터 상태의 스크린이 카드 자리로 돌아간다.
  useEffect(() => {
    if (!closing) return;
    const el = screenRef.current;
    const target = closing.target;
    if (!el || !target) {
      const timer = window.setTimeout(onClosed, RETURN_S * 1000);
      return () => window.clearTimeout(timer);
    }
    const r = el.getBoundingClientRect();
    const s = target.width / Math.max(1, r.width);
    const opts = { duration: RETURN_S, ease: [0.4, 0, 0.2, 1] as const };
    animate(x, x.get() + target.left + target.width / 2 - (r.left + r.width / 2), opts);
    animate(y, y.get() + target.top + target.height / 2 - (r.top + r.height / 2), opts);
    void animate(scale, scale.get() * s, opts).then(onClosed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  const lit = settled && !closing;
  const showPlayer = Boolean(embedUrl) && settled && !closing;
  const posterVisible = !(showPlayer && playerLoaded);
  const lightTransition = instant ? { duration: 0 } : { duration: closing ? 0.25 : LIGHT_S, ease: "easeInOut" as const };
  const showThumb = Boolean(thumbnail) && !hasThumbError;

  return (
    <motion.div
      custom={direction}
      variants={stageVariants}
      initial={instant ? false : "enter"}
      animate="center"
      exit={instant ? undefined : "exit"}
      transition={{ duration: origin ? 0.01 : 0.3, ease: "easeOut" }}
      className="relative flex w-full flex-col items-center"
    >
      {box && (
        <>
          <div className="relative" style={{ width: box.width + 12, height: box.height + 12 }}>
            {/* 앰비언트 조명 - 스크린 뒤로 영상 썸네일 색이 번진다(저사양이면 은은한 단색 빛). */}
            {lowPower || !showThumb ? (
              <motion.span
                aria-hidden
                className="pointer-events-none absolute -inset-[18%] bg-[radial-gradient(closest-side,rgba(255,226,170,0.16),transparent)]"
                initial={{ opacity: 0 }}
                animate={{ opacity: lit ? 1 : 0 }}
                transition={lightTransition}
              />
            ) : (
               
              <motion.img
                src={thumbnail!}
                alt=""
                aria-hidden
                className="pointer-events-none absolute -inset-x-[14%] -inset-y-[22%] h-[144%] w-[128%] max-w-none object-cover blur-[64px] saturate-[1.6]"
                initial={{ opacity: 0 }}
                animate={{ opacity: lit ? 0.42 : 0 }}
                transition={lightTransition}
              />
            )}

            {/* 스크린(베젤 포함) */}
            <motion.div
              ref={(el) => {
                screenRef.current = el;
                onScreenEl(el);
              }}
              onClick={(e) => e.stopPropagation()}
              style={{ x, y, scale }}
              className="absolute inset-0 bg-[#07070a] p-1.5 shadow-[0_40px_90px_-30px_rgba(0,0,0,1)] ring-1 ring-star/20 [&:fullscreen]:bg-black [&:fullscreen]:p-0 [&:fullscreen]:ring-0"
            >
              <motion.div
                className="relative h-full w-full overflow-hidden bg-black"
                initial={opensFromLine ? { clipPath: "inset(49.6% 0% 49.6% 0%)" } : false}
                animate={{ clipPath: "inset(0% 0% 0% 0%)" }}
                transition={{ duration: OPEN_S, ease: [0.65, 0, 0.35, 1], delay: opensFromLine ? 0.12 : 0 }}
              >
                {showPlayer && (
                  <iframe
                    src={embedUrl!}
                    title={video.title}
                    onLoad={() => setPlayerLoaded(true)}
                    className="absolute inset-0 h-full w-full"
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                  />
                )}

                {embedUrl ? (
                  <motion.div
                    aria-hidden={!posterVisible}
                    className="pointer-events-none absolute inset-0"
                    initial={false}
                    animate={{ opacity: posterVisible ? 1 : 0 }}
                    transition={{ duration: instant ? 0 : closing ? 0.15 : 0.6 }}
                  >
                    {showThumb ? (
                       
                      <motion.img
                        src={thumbnail!}
                        alt=""
                        onError={() => setHasThumbError(true)}
                        className="h-full w-full object-cover"
                        initial={instant ? false : { filter: "brightness(0.8)", scale: 1 }}
                        // 플레이어가 준비되는 동안 포스터가 아주 천천히 다가온다(켄 번스) - 로딩 대기가 멈춤이 아니라 연출로 보이게.
                        animate={{
                          filter: lit || instant ? "brightness(1)" : "brightness(0.8)",
                          scale: lit && !lowPower ? 1.06 : 1,
                        }}
                        transition={{
                          filter: lightTransition,
                          scale: lit && !lowPower ? { duration: 9, ease: "linear" } : { duration: 0.2 },
                        }}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-3xl text-star/40">▶</div>
                    )}
                    {settled && !closing && !instant && (
                      <span className="absolute bottom-3 left-1/2 -translate-x-1/2 animate-pulse font-display text-[10px] tracking-[0.35em] text-text/70 [text-shadow:0_1px_6px_rgba(0,0,0,0.8)] sm:bottom-5 sm:text-[11px]">
                        NOW LOADING
                      </span>
                    )}
                  </motion.div>
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-5 bg-black/40 p-6 text-center">
                    {showThumb ? (
                      // eslint-disable-next-line @next/next/no-img-element -- 외부 플랫폼 썸네일이라 next/image 대상이 아님
                      <img
                        src={thumbnail!}
                        alt={video.title}
                        onError={() => setHasThumbError(true)}
                        className="max-h-[50%] max-w-full object-contain opacity-80"
                      />
                    ) : (
                      <span className="text-3xl text-star/50">▶</span>
                    )}
                    {stagePopup && onStagePopup ? (
                      <StageSoopPanel video={video} state={soopState} onPlay={onStagePopup} />
                    ) : (
                      <a
                        href={getVideoWatchUrl(video.platform, video.video_id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="border border-text-soft/40 px-6 py-3 text-sm tracking-[0.2em] text-text transition-colors hover:border-pink hover:text-pink"
                      >
                        {getWatchButtonLabel(video.platform)}
                      </a>
                    )}
                  </div>
                )}
              </motion.div>

              {/* 다음 영상이 열릴 때 가운데에서 퍼지는 빛줄기 */}
              {opensFromLine && (
                <motion.span
                  aria-hidden
                  className="pointer-events-none absolute left-[6%] right-[6%] top-1/2 h-px -translate-y-1/2 bg-[linear-gradient(90deg,transparent,rgba(255,240,205,0.95),transparent)] shadow-[0_0_18px_4px_rgba(255,220,160,0.45)]"
                  initial={{ opacity: 0, scaleX: 0.2 }}
                  animate={{ opacity: [0, 1, 0], scaleX: [0.2, 1, 1] }}
                  transition={{ duration: OPEN_S + 0.12, times: [0, 0.3, 1], ease: "easeOut" }}
                />
              )}
            </motion.div>
          </div>

          {/* 영상 정보 - 전체화면 대체 방식에서는 스크린만 남긴다 */}
          {!cssFullscreen && (
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={instant ? false : { opacity: 0, y: 8 }}
            animate={lit || instant ? { opacity: 1, y: 0 } : { opacity: 0, y: closing ? 0 : 8 }}
            transition={instant ? { duration: 0 } : { duration: closing ? 0.2 : 0.6, ease: "easeOut", delay: lit ? 0.2 : 0 }}
            className="mt-6 flex w-full max-w-2xl flex-col items-center px-2"
          >
            {info}
          </motion.div>
          )}
        </>
      )}
    </motion.div>
  );
}

/** 무대 모드 SOOP - 스크린 자리에 재생 창 상태를 보여준다(영상은 공식 플레이어 창 하나에서 재생). */
function StageSoopPanel({
  video,
  state,
  onPlay,
}: {
  video: VideoItem;
  state: SoopPopupState;
  onPlay: (video: VideoItem) => void;
}) {
  const mine = state && state.video.id === video.id ? state : null;
  const btn =
    "border px-5 py-2.5 text-xs tracking-[0.2em] transition-colors sm:px-6 sm:py-3 sm:text-sm";
  if (mine?.status === "playing") {
    return (
      <div className="flex flex-col items-center gap-3">
        <span className="animate-pulse font-display text-[10px] tracking-[0.45em] text-star/85 sm:text-[11px]">
          NOW PLAYING ON SOOP
        </span>
        <p className="break-keep text-xs text-text-soft sm:text-sm">SOOP 공식 플레이어 창에서 재생 중입니다</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button type="button" onClick={soopFocusPopup} className={`${btn} border-star/50 text-star hover:border-star hover:bg-star/10`}>
            [ 재생 창 보기 ]
          </button>
          <button type="button" onClick={soopClosePopup} className={`${btn} border-text-soft/40 text-text hover:border-pink hover:text-pink`}>
            [ 재생 창 닫기 ]
          </button>
        </div>
      </div>
    );
  }
  if (mine?.status === "blocked") {
    return (
      <div className="flex flex-col items-center gap-3">
        <span className="font-display text-[10px] tracking-[0.45em] text-pink/80 sm:text-[11px]">POPUP BLOCKED</span>
        <p className="break-keep text-xs leading-relaxed text-text-soft sm:text-sm">
          주소창 오른쪽의 팝업 차단 아이콘에서 이 사이트의 팝업을 허용한 뒤 다시 시도해주세요.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button type="button" onClick={() => onPlay(video)} className={`${btn} border-star/50 text-star hover:border-star hover:bg-star/10`}>
            [ 다시 시도 ]
          </button>
          <a
            href={getVideoWatchUrl(video.platform, video.video_id)}
            target="_blank"
            rel="noopener noreferrer"
            className={`${btn} border-text-soft/40 text-text hover:border-star hover:text-star`}
          >
            [ SOOP 공식 사이트에서 열기 ]
          </a>
        </div>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onPlay(video)}
      className={`${btn} border-star/50 text-star hover:border-star hover:bg-star/10`}
    >
      ▶ SOOP 공식 플레이어로 재생
    </button>
  );
}
