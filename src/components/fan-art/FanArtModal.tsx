"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, animate, motion, useMotionValue } from "framer-motion";
import { useInstantMotion } from "@/lib/useInstantMotion";
import { deleteFanArt, getFanArtImageUrl } from "@/lib/fanArt";
import { toErrorMessage } from "@/lib/letters";
import type { FanArt } from "@/lib/types";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { useSiteMode } from "@/context/SiteModeContext";

interface FanArtModalProps {
  arts: FanArt[];
  index: number | null;
  /** 누른 카드의 화면 위치 - 있으면 그 자리에서 화면 가운데로 커진다. */
  origin?: DOMRect | null;
  onClose: () => void;
  onNavigate: (index: number) => void;
  onDeleted: (id: string) => void;
}

function ModalArtImage({ src, onReady }: { src: string; onReady: () => void }) {
  const [hasError, setHasError] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  // 목록 썸네일과 같은 주소라 이미 받아 둔 경우가 많다 - 그때는 onLoad 전에 complete다.
  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) onReady();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (hasError) {
    return (
      <div className="flex h-[40vh] w-[80vw] max-w-md flex-col items-center justify-center gap-3 bg-bg-soft text-star/50">
        <span className="text-2xl">✦</span>
        <span className="text-xs tracking-[0.2em] text-text-soft/50">
          이미지를 불러올 수 없습니다
        </span>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- 원본 비율 그대로 보여주는 라이트박스라 next/image의 고정 크기 요구사항과 맞지 않음
    <img
      ref={imgRef}
      src={src}
      alt="팬아트"
      onLoad={onReady}
      onError={() => {
        setHasError(true);
        onReady();
      }}
      className="max-h-[68vh] max-w-full object-contain"
    />
  );
}

/**
 * 팬아트 확대 보기 - 주변이 어두워지고 누른 작품이 화면 가운데로 커진다. 작품명·작가명은 기존 데이터가
 * 있을 때만 그림 아래에 보여준다(메시지는 표시하지 않는다). 닫기 버튼·Esc·바깥 클릭으로 닫는다.
 */
export default function FanArtModal({ arts, index, origin = null, onClose, onNavigate, onDeleted }: FanArtModalProps) {
  const art = index !== null ? arts[index] : null;
  const { isContributeMode } = useSiteMode();

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  function closeModal() {
    setConfirmOpen(false);
    setDeleteError("");
    onClose();
  }

  function navigate(nextIndex: number) {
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
  }, [art, index, arts.length]);

  return (
    <>
    <AnimatePresence>
      {art && index !== null && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          onClick={closeModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
        >
          <button
            type="button"
            onClick={closeModal}
            aria-label="닫기"
            className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center text-2xl text-text/80 transition-colors hover:text-pink sm:right-6 sm:top-6"
          >
            ✕
          </button>

          {arts.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate((index - 1 + arts.length) % arts.length);
                }}
                aria-label="이전 작품"
                className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-3xl text-text/70 transition-colors hover:text-pink sm:left-6"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate((index + 1) % arts.length);
                }}
                aria-label="다음 작품"
                className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-3xl text-text/70 transition-colors hover:text-pink sm:right-6"
              >
                ›
              </button>
            </>
          )}

          <ZoomStage
            key={art.id}
            origin={origin}
            caption={
              <>
                <ArtCaption art={art} />
                {deleteError && <p className="mt-3 text-center text-xs text-pink">{deleteError}</p>}
                {/* 운영 테스트 전용 구분: 삭제는 관리자 화면에서만 보인다. */}
                {!isContributeMode && (
                  <div className="mt-4 flex justify-center border-t border-white/10 pt-4">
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
            src={getFanArtImageUrl(art.image_path)}
          />

          {arts.length > 1 && (
            <span className="absolute bottom-6 left-1/2 -translate-x-1/2 text-xs tracking-[0.2em] text-text-soft">
              {index + 1} / {arts.length}
            </span>
          )}
        </motion.div>
      )}
    </AnimatePresence>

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

/** 그림 아래 문구 - 작품명과 작가명 중 있는 것만. 둘 다 없으면 아무것도 그리지 않는다. */
function ArtCaption({ art }: { art: FanArt }) {
  const title = art.title?.trim();
  const nickname = art.nickname?.trim();
  if (!title && !nickname) return null;
  return (
    <div data-fanart-caption className="mt-4 flex max-w-md break-keep [overflow-wrap:anywhere] flex-col items-center gap-1 px-2 text-center">
      {title && <p className="font-serif-kr text-base text-text sm:text-lg">{title}</p>}
      {nickname && <p className="text-xs tracking-[0.15em] text-text-soft">by {nickname}</p>}
    </div>
  );
}

/**
 * 작품이 놓일 자리. origin(누른 카드 위치)이 있으면 그림이 준비되는 순간 실제 최종 크기를 재서,
 * 카드 자리·크기에서 화면 가운데 최종 크기로 커지게 한다. origin이 없거나 모션 줄이기면 바로 보여준다.
 */
function ZoomStage({
  origin,
  caption,
  src,
}: {
  origin: DOMRect | null;
  caption: ReactNode;
  src: string;
}) {
  const instant = useInstantMotion();
  const scope = useRef<HTMLDivElement>(null);
  const zoom = origin !== null && !instant;
  const [shown, setShown] = useState(!zoom);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(1);
  const doneRef = useRef(false);

  function handleReady() {
    if (doneRef.current) return;
    doneRef.current = true;
    const el = scope.current;
    if (!zoom || !el || !origin) {
      setShown(true);
      return;
    }
    const r = el.getBoundingClientRect();
    const dx = origin.left + origin.width / 2 - (r.left + r.width / 2);
    const dy = origin.top + origin.height / 2 - (r.top + r.height / 2);
    const s = Math.max(0.08, Math.min(1, origin.width / Math.max(1, r.width)));
    // 카드 자리·크기에서 시작해 제자리(0, 0, 1)로 - 화면 가운데에서 최종 크기가 된다.
    x.set(dx);
    y.set(dy);
    scale.set(s);
    setShown(true);
    const opts = { duration: 0.55, ease: [0.22, 1, 0.36, 1] as const };
    animate(x, 0, opts);
    animate(y, 0, opts);
    animate(scale, 1, opts);
  }

  return (
    <motion.div
      onClick={(e) => e.stopPropagation()}
      initial={zoom ? false : instant ? false : { opacity: 0, scale: 0.96 }}
      animate={zoom ? undefined : { opacity: 1, scale: 1 }}
      exit={instant ? undefined : { opacity: 0, scale: 0.97 }}
      transition={{ duration: instant ? 0 : 0.3, ease: "easeOut" }}
      className="flex max-h-[85vh] max-w-3xl flex-col items-center"
    >
      <motion.div
        ref={scope}
        data-fanart-zoom
        style={{ opacity: shown ? 1 : 0, x, y, scale }}
        className="flex items-center justify-center bg-black/30 p-4 shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
      >
        <ModalArtImage src={src} onReady={handleReady} />
      </motion.div>
      <motion.div
        initial={instant ? false : { opacity: 0, y: 6 }}
        animate={shown ? { opacity: 1, y: 0 } : undefined}
        transition={{ delay: instant ? 0 : zoom ? 0.35 : 0.1, duration: instant ? 0 : 0.4 }}
      >
        {caption}
      </motion.div>
    </motion.div>
  );
}
