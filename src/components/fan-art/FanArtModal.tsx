"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, animate, motion, useMotionValue } from "framer-motion";
import { useInstantMotion } from "@/lib/useInstantMotion";
import { deleteFanArt, getFanArtImageUrl, getFanArtThumb } from "@/lib/fanArt";
import { toErrorMessage } from "@/lib/letters";
import type { FanArt } from "@/lib/types";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { useSiteMode } from "@/context/SiteModeContext";
import { SITE_EDIT_DELETE_ENABLED } from "@/lib/useIsAdmin";
import { formatArtNumber } from "./FanArtCard";

interface FanArtModalProps {
  arts: FanArt[];
  index: number | null;
  /** 누른 작품 액자의 화면 위치 - 있으면 그 자리에서 화면 가운데로 커진다. */
  origin?: DOMRect | null;
  onClose: () => void;
  onNavigate: (index: number) => void;
  onDeleted: (id: string) => void;
}

/** 점등 감상 타이밍(초). 작품이 자리 잡는 동안(ZOOM_S) 조명이 꺼져 있다가, 깜빡임 없이 천천히 켜진다. */
const ZOOM_S = 0.6;
const LIGHT_S = 1.2;
const PLATE_DELAY_S = 0.55;
/** 이전·다음: 조명이 꺼지고(DIM_S) 작품이 바뀐 뒤 다시 켜진다. */
const DIM_S = 0.35;
/** 닫기: 작품이 원래 액자 자리로 돌아간다. */
const RETURN_S = 0.5;
const ZOOM_EASE = [0.22, 1, 0.36, 1] as const;
const SWIPE_MIN_PX = 50;
/** 전시 관람(자동 넘김) - 한 작품을 보여주는 시간. 다음 작품 원본 1장만 미리 받는다. */
const TOUR_MS = 7000;

/** 작은 원본은 원래 크기의 이 배수까지만 키운다 - 더 키우면 흐려져 작품이 상해 보인다. */
const MAX_UPSCALE = 2;

/** 작품 그림 영역의 크기 - 원본 비율 그대로, 화면 안(명패 자리를 남기고)에 들어오게 한다. */
function fitImageBox(ratio: number, naturalWidth: number | null) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const mobile = vw < 640;
  const maxW = Math.min(vw - (mobile ? 56 : 200), 960, naturalWidth ? naturalWidth * MAX_UPSCALE : Infinity);
  const maxH = vh * (mobile ? 0.56 : 0.62);
  const width = Math.min(maxW, maxH * ratio);
  return { width: Math.round(width), height: Math.round(width / ratio) };
}

/** 목록에서 이 작품의 액자가 지금 화면에 보이면 그 위치(닫을 때 돌아갈 자리). */
function findVisibleCardFrame(id: string): DOMRect | null {
  const el = document.querySelector(`[data-fanart-id="${CSS.escape(id)}"] [data-fanart-frame]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.bottom < 0 || r.top > window.innerHeight || r.width === 0) return null;
  return r;
}

/**
 * 팬아트 점등 감상 - 전시실 조명이 꺼지고(주변이 어두워짐), 누른 작품이 액자째 화면 가운데로 옮겨와
 * 자리를 잡으면 위에서 스포트라이트가 천천히 켜지고 명패가 올라온다. 이전·다음은 조명이 꺼졌다 다음
 * 작품에서 다시 켜지고, 닫으면 작품이 목록의 원래 액자 자리로 돌아간다. 확대 감상은 항상 원본을 쓴다
 * (목록 썸네일은 원본이 도착하기 전 잠깐 같은 자리에 깔아 두기만 한다). 닫기 버튼·Esc·바깥 클릭·
 * 좌우 키·모바일 좌우 밀기로 조작한다. 모션 줄이기면 효과 없이 바로 보여준다.
 */
export default function FanArtModal({ arts, index, origin = null, onClose, onNavigate, onDeleted }: FanArtModalProps) {
  const art = index !== null ? arts[index] : null;
  const instant = useInstantMotion();
  const { isContributeMode } = useSiteMode();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  /** 닫는 중이면 작품이 돌아갈 목록 액자 위치(보이지 않으면 null - 그냥 어두워지며 닫힌다). */
  const [closing, setClosing] = useState<{ target: DOMRect | null } | null>(null);
  /** 좌우 밀기(터치·펜·마우스 공통) - 작품 위에서 밀어도 넘어간다. 밀고 난 직후의 클릭(닫기)은 무시한다. */
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);
  /** 전시 관람 중인지 - 전체화면(지원 브라우저)으로 7초마다 조명이 꺼졌다 다음 작품에서 켜진다. BGM은 그대로. */
  const [touring, setTouring] = useState(false);

  function startTour() {
    setTouring(true);
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(() => {});
  }

  function stopTour() {
    setTouring(false);
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }

  // 전체화면을 Esc 등으로 빠져나오면 관람도 멈춘다.
  useEffect(() => {
    if (!touring) return;
    const onChange = () => {
      if (!document.fullscreenElement) setTouring(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [touring]);

  // 이전·다음 작품 원본만 미리 받아 둔다(수동·자동 공통, 그 밖의 원본은 받지 않는다).
  useEffect(() => {
    if (index === null || arts.length < 2) return;
    const around = new Set([(index + 1) % arts.length, (index - 1 + arts.length) % arts.length]);
    for (const i of around) {
      if (i === index) continue;
      const preload = new Image();
      preload.decoding = "async";
      preload.src = getFanArtImageUrl(arts[i].image_path);
    }
  }, [index, arts]);

  // 자동 감상: TOUR_MS마다 다음 작품으로(손으로 넘기면 시간이 다시 시작). 마지막 작품까지 보면
  // 처음으로 돌아가지 않고 관람을 끝낸다(마지막 작품은 그대로 두고 전체화면만 빠져나온다).
  useEffect(() => {
    if (!touring || index === null || arts.length < 2 || closing) return;
    const isLast = index === arts.length - 1;
    const timer = window.setTimeout(() => {
      if (isLast) stopTour();
      else onNavigate(index + 1);
    }, TOUR_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touring, index, arts, closing, onNavigate]);

  function handlePointerDown(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    swipeRef.current = { x: e.clientX, y: e.clientY };
  }

  function handlePointerUp(e: React.PointerEvent) {
    const start = swipeRef.current;
    swipeRef.current = null;
    if (!start || index === null || arts.length < 2) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dy) > Math.abs(dx)) return;
    suppressClickRef.current = true;
    window.setTimeout(() => (suppressClickRef.current = false), 350);
    navigate(dx < 0 ? (index + 1) % arts.length : (index - 1 + arts.length) % arts.length);
  }

  function finishClose() {
    setClosing(null);
    onClose();
  }

  function closeModal() {
    if (!art || closing) return;
    if (touring) stopTour();
    setConfirmOpen(false);
    setDeleteError("");
    if (instant) {
      onClose();
      return;
    }
    setClosing({ target: findVisibleCardFrame(art.id) });
  }

  function navigate(nextIndex: number) {
    if (closing) return;
    setConfirmOpen(false);
    setDeleteError("");
    onNavigate(nextIndex);
  }

  async function handleConfirmDelete() {
    if (!art) return;
    setIsDeleting(true);
    setDeleteError("");
    try {
      await deleteFanArt(art);
      setConfirmOpen(false);
      setIsDeleting(false);
      onDeleted(art.id);
    } catch (err) {
      setIsDeleting(false);
      setDeleteError(toErrorMessage(err, "팬아트를 삭제하지 못했습니다."));
    }
  }

  useEffect(() => {
    if (art === null) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(e: KeyboardEvent) {
      if (index === null) return;
      if (e.key === "Escape") closeModal();
      if (e.key === "ArrowLeft") navigate((index - 1 + arts.length) % arts.length);
      if (e.key === "ArrowRight") navigate((index + 1) % arts.length);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [art, index, arts.length, closing]);

  const open = art !== null && index !== null;

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            key="fanart-exhibit"
            initial={{ opacity: 0 }}
            animate={{ opacity: closing ? 0 : 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: instant ? 0 : closing ? RETURN_S : 0.45, ease: "easeInOut" }}
            onClick={() => {
              if (!suppressClickRef.current) closeModal();
            }}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => (swipeRef.current = null)}
            className="fixed inset-0 z-50 touch-pan-y bg-[#040407]/[0.96]"
          />
        )}
      </AnimatePresence>

      {/* 작품 무대 - 배경과 따로 두어, 닫을 때 배경이 어두워지는 동안 작품이 목록 자리로 날아갈 수 있게 한다. */}
      {open && (
        <div
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => (swipeRef.current = null)}
        >
          <motion.button
            type="button"
            onClick={closeModal}
            aria-label="닫기"
            animate={{ opacity: closing ? 0 : 1 }}
            className="pointer-events-auto absolute right-3 top-3 flex h-11 w-11 items-center justify-center text-2xl text-text/70 transition-colors hover:text-pink sm:right-6 sm:top-6"
          >
            ✕
          </motion.button>

          {/* 감상 방식 - 기본은 수동(좌우 버튼·키·밀기), 자동은 7초마다 다음 작품(누를 때만 전체화면 요청) */}
          {arts.length > 1 && !closing && (
            <div
              role="group"
              aria-label="감상 방식"
              className="pointer-events-auto absolute left-3 top-3 flex h-11 items-center gap-1 text-[11px] tracking-[0.2em] sm:left-6 sm:top-6"
            >
              <button
                type="button"
                aria-pressed={!touring}
                onClick={() => touring && stopTour()}
                className={`px-2 py-2 transition-colors ${touring ? "text-text/45 hover:text-text" : "text-star"}`}
              >
                수동 감상
              </button>
              <span aria-hidden className="text-text/25">·</span>
              <button
                type="button"
                aria-pressed={touring}
                onClick={() => !touring && startTour()}
                className={`px-2 py-2 transition-colors ${touring ? "text-star" : "text-text/45 hover:text-text"}`}
              >
                {touring ? "❚❚ 자동 감상 중" : "▷ 자동 감상"}
              </button>
            </div>
          )}

          {touring && !closing && (
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-white/5">
              <span key={art.id} className="block h-full origin-left bg-star/50" style={{ animation: `tour-progress ${TOUR_MS}ms linear forwards` }} />
            </span>
          )}

          {arts.length > 1 && !closing && (
            <>
              <button
                type="button"
                onClick={() => navigate((index - 1 + arts.length) % arts.length)}
                aria-label="이전 작품"
                className="pointer-events-auto absolute left-1 top-1/2 flex h-12 w-10 -translate-y-1/2 items-center justify-center text-3xl text-text/50 transition-colors hover:text-star sm:left-6 sm:w-12"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => navigate((index + 1) % arts.length)}
                aria-label="다음 작품"
                className="pointer-events-auto absolute right-1 top-1/2 flex h-12 w-10 -translate-y-1/2 items-center justify-center text-3xl text-text/50 transition-colors hover:text-star sm:right-6 sm:w-12"
              >
                ›
              </button>
            </>
          )}

          <AnimatePresence mode="wait" initial={false}>
            <ExhibitStage
              key={art.id}
              art={art}
              number={index + 1}
              // 처음 연 작품만 목록 자리에서 커진다(이전·다음은 FanArtGallery가 origin을 비워 조명 전환으로 바뀐다).
              origin={origin}
              closing={closing}
              onClosed={finishClose}
              instant={instant}
              extra={
                <>
                  {deleteError && <p className="mt-3 text-center text-xs text-pink">{deleteError}</p>}
                  {/* 사이트 안 삭제는 꺼 두었다(관리자는 Supabase 대시보드에서 삭제) - SITE_EDIT_DELETE_ENABLED 참고. */}
                  {SITE_EDIT_DELETE_ENABLED && !isContributeMode && (
                    <div className="pointer-events-auto mt-4 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setConfirmOpen(true)}
                        className="border border-pink/30 px-4 py-1.5 text-[11px] tracking-[0.15em] text-pink/80 transition-colors hover:border-pink hover:text-pink"
                      >
                        팬아트 삭제
                      </button>
                    </div>
                  )}
                </>
              }
            />
          </AnimatePresence>

          {arts.length > 1 && (
            <motion.span
              animate={{ opacity: closing ? 0 : 1 }}
              className="absolute bottom-5 left-1/2 -translate-x-1/2 font-display text-[11px] tracking-[0.3em] text-text-soft/70"
            >
              {index + 1} / {arts.length}
            </motion.span>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        message="정말 이 팬아트를 삭제하시겠습니까?"
        isProcessing={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}

function ExhibitStage({
  art,
  number,
  origin,
  closing,
  onClosed,
  instant,
  extra,
}: {
  art: FanArt;
  number: number;
  origin: DOMRect | null;
  closing: { target: DOMRect | null } | null;
  onClosed: () => void;
  instant: boolean;
  extra: ReactNode;
}) {
  const thumb = getFanArtThumb(art.id);
  const original = getFanArtImageUrl(art.image_path);
  const [measured, setMeasured] = useState<{ width: number; height: number } | null>(null);
  const natural = thumb ?? measured;
  const ratio = natural ? natural.width / Math.max(1, natural.height) : null;
  const naturalWidth = natural?.width ?? null;
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const [originalLoaded, setOriginalLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  /** 작품이 자리를 잡았는지 - 그 뒤에 조명이 켜진다. */
  const [settled, setSettled] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(1);
  const zoomFrom = useRef(origin);

  // 원본 비율이 정해지면(썸네일 정보 또는 원본 크기) 화면에 맞는 크기를 정하고, 창 크기가 바뀌면 다시 맞춘다.
  useLayoutEffect(() => {
    if (!ratio) return;
    const update = () => setBox(fitImageBox(ratio, naturalWidth));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [ratio, naturalWidth]);

  // 자리를 잡는 순간: 목록 액자 위치·크기에서 가운데 최종 크기로 옮겨 온다(처음 연 작품만).
  useLayoutEffect(() => {
    if (!box || settled) return;
    const from = zoomFrom.current;
    const el = frameRef.current;
    if (instant || !from || !el) {
      setSettled(true);
      return;
    }
    zoomFrom.current = null;
    const r = el.getBoundingClientRect();
    x.set(from.left + from.width / 2 - (r.left + r.width / 2));
    y.set(from.top + from.height / 2 - (r.top + r.height / 2));
    scale.set(Math.max(0.05, Math.min(1, from.width / Math.max(1, r.width))));
    const opts = { duration: ZOOM_S, ease: ZOOM_EASE };
    animate(x, 0, opts);
    animate(y, 0, opts);
    void animate(scale, 1, opts).then(() => setSettled(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box]);

  // 닫기: 작품이 목록의 원래 액자 자리로 돌아간다(보이지 않으면 배경과 함께 어두워지기만 한다).
  useEffect(() => {
    if (!closing) return;
    const el = frameRef.current;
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
  const lightTransition = instant ? { duration: 0 } : { duration: closing ? 0.25 : LIGHT_S, ease: "easeInOut" as const };
  const title = art.title?.trim();
  const nickname = art.nickname?.trim();

  return (
    <motion.div
      initial={instant ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={instant ? undefined : { opacity: 0, filter: "brightness(0.3)", transition: { duration: DIM_S, ease: "easeIn" } }}
      transition={{ duration: origin ? 0.01 : 0.3 }}
      className="relative flex flex-col items-center"
    >
      {/* 크기를 모르는 새 작품은 원본을 먼저 받아 비율을 잰다. */}
      {!ratio && !hasError && (
        // eslint-disable-next-line @next/next/no-img-element -- 크기 측정용(보이지 않음)
        <img
          src={original}
          alt=""
          className="hidden"
          onLoad={(e) => setMeasured({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
          onError={() => setHasError(true)}
        />
      )}
      {hasError && !ratio && (
        <div className="flex h-[40vh] w-[80vw] max-w-md flex-col items-center justify-center gap-3 bg-bg-soft text-star/50">
          <span className="text-2xl">✦</span>
          <span className="text-xs tracking-[0.2em] text-text-soft/50">이미지를 불러올 수 없습니다</span>
        </div>
      )}

      {box && (
        <>
          {/* 스포트라이트 - 위에서 작품으로 떨어지는 빛과, 벽에 번지는 빛. */}
          <motion.span
            aria-hidden
            className="pointer-events-none absolute bottom-[30%] left-1/2 h-[100vh] w-[min(130vw,1200px)] -translate-x-1/2 bg-[radial-gradient(ellipse_30%_100%_at_50%_0%,rgba(255,236,196,0.24),rgba(255,236,196,0.07)_55%,transparent_80%)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: lit ? 1 : 0 }}
            transition={lightTransition}
          />
          <motion.span
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-[45%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(255,230,180,0.17),transparent)]"
            style={{ width: box.width * 1.7, height: box.height * 1.5 }}
            initial={{ opacity: 0 }}
            animate={{ opacity: lit ? 1 : 0 }}
            transition={lightTransition}
          />

          {/* 액자 */}
          <motion.div
            ref={frameRef}
            onClick={(e) => e.stopPropagation()}
            style={{ x, y, scale }}
            className="pointer-events-auto relative touch-pan-y bg-[#0d0c12] p-3 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.95)] ring-1 ring-star/20 sm:p-5"
          >
            <motion.div
              className="relative overflow-hidden ring-1 ring-white/[0.06]"
              style={{ width: box.width, height: box.height }}
              initial={instant ? false : { filter: "brightness(0.5)" }}
              animate={{ filter: lit || instant ? "brightness(1)" : "brightness(0.5)" }}
              transition={lightTransition}
            >
              {thumb && !originalLoaded && (
                // eslint-disable-next-line @next/next/no-img-element -- 원본이 오기 전 같은 자리에 잠깐 깔아 두는 목록 썸네일
                <img src={thumb.src} alt="" aria-hidden draggable={false} className="absolute inset-0 h-full w-full object-contain" />
              )}
              {/* eslint-disable-next-line @next/next/no-img-element -- 원본 비율 그대로 보여주는 감상 화면(Storage 원본) */}
              <img
                src={original}
                alt={title ? `팬아트 「${title}」` : "팬아트"}
                draggable={false}
                onLoad={() => setOriginalLoaded(true)}
                onError={() => setHasError(true)}
                className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-500 ${originalLoaded ? "opacity-100" : "opacity-0"}`}
              />
            </motion.div>
          </motion.div>

          {/* 명패 */}
          <motion.div
            initial={instant ? false : { opacity: 0, y: 8 }}
            animate={lit || instant ? { opacity: 1, y: 0 } : { opacity: 0, y: closing ? 0 : 8 }}
            transition={instant ? { duration: 0 } : { duration: closing ? 0.2 : 0.7, ease: "easeOut", delay: lit ? PLATE_DELAY_S : 0 }}
            className="mt-5 flex flex-col items-center"
          >
            <div className="flex max-w-[min(88vw,28rem)] break-keep [overflow-wrap:anywhere] flex-col items-center gap-1 border border-star/25 bg-gradient-to-b from-[#241e14] to-[#14110b] px-6 py-2.5 text-center shadow-[inset_0_1px_0_rgba(255,230,170,0.14),0_8px_20px_-8px_rgba(0,0,0,0.9)]">
              <span className="font-display text-[10px] tracking-[0.35em] text-star/75">{formatArtNumber(number)}</span>
              {title && <p className="font-serif-kr text-base text-text sm:text-lg">{title}</p>}
              {nickname && <p className="text-xs tracking-[0.12em] text-text-soft">{nickname}</p>}
            </div>
            {extra}
          </motion.div>
        </>
      )}
    </motion.div>
  );
}
