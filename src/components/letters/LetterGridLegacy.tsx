"use client";

/**
 * [기존 운영 연출] 미리보기 쿠키가 없는 방문자에게 보여주는 편지 봉투 연출(커밋 0c854ec 그대로).
 * 새 4.5초 연출은 LetterGrid.tsx(미리보기 전용) - 정식 공개 때 이 파일들(*Legacy)을 정리하면 된다.
 */

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { fetchApprovedLetters, toErrorMessage } from "@/lib/letters";
import type { Letter } from "@/lib/types";
import LetterCard from "./LetterCardLegacy";
import LetterModal from "./LetterModalLegacy";
import LetterEnvelope, { ENVELOPE_REVEAL_TOTAL, type EnvelopePhase } from "./LetterEnvelopeLegacy";
import LetterBurstSlot from "./LetterBurstSlotLegacy";
import StatusToast from "@/components/ui/StatusToast";

type Status = "loading" | "success" | "error";

/** 봉투에서 튀어나오는 편지 수 - 나머지 편지는 개봉 연출 뒤 목록에 이어서 나타난다. */
const BURST_COUNT = 6;

export default function LetterGridLegacy() {
  const [status, setStatus] = useState<Status>("loading");
  const [letters, setLetters] = useState<Letter[]>([]);
  const [errorMessage, setErrorMessage] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  /** 상세 화면을 처음 연 카드 - 좌우로 넘겨도 닫을 때는 이 카드 자리로 돌아간다(shared layout). */
  const [originId, setOriginId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [phase, setPhase] = useState<EnvelopePhase>("sealed");
  const prefersReducedMotion = useReducedMotion() === true;
  const mouthRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const openRequestedRef = useRef(false);

  const activeIndex = activeId ? letters.findIndex((l) => l.id === activeId) : -1;
  const activeLetter = activeIndex >= 0 ? letters[activeIndex] : null;

  function openLetter(id: string) {
    setOriginId(id);
    setActiveId(id);
  }

  function showSibling(offset: number) {
    const next = letters[activeIndex + offset];
    if (next) setActiveId(next.id);
  }

  /** 봉투 개봉은 한 번만 - 연속 클릭/탭도 ref로 막는다. 모션 줄이기면 즉시 목록을 보여준다. */
  function handleOpenEnvelope() {
    if (openRequestedRef.current) return;
    openRequestedRef.current = true;
    setPhase(prefersReducedMotion ? "open" : "opening");
    stageRef.current?.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
  }

  useEffect(() => {
    if (phase !== "opening") return;
    const timer = window.setTimeout(() => setPhase("open"), ENVELOPE_REVEAL_TOTAL * 1000);
    return () => window.clearTimeout(timer);
  }, [phase]);

  function handleLetterUpdated(updated: Letter) {
    setLetters((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
    setStatusMessage("편지가 수정되었습니다.");
  }

  function handleLetterDeleted(id: string) {
    setLetters((prev) => prev.filter((l) => l.id !== id));
    setActiveId(null);
    setStatusMessage("편지가 삭제되었습니다.");
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const data = await fetchApprovedLetters();
        if (cancelled) return;
        setLetters(data);
        setStatus("success");
      } catch (err) {
        if (cancelled) return;
        setErrorMessage(toErrorMessage(err, "편지를 불러오지 못했습니다."));
        setStatus("error");
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (status === "loading") {
    return (
      <div className="flex flex-col items-center gap-4 py-24 text-text-soft">
        <span className="animate-pulse text-2xl text-star">✦</span>
        <p className="text-sm tracking-[0.2em]">편지를 불러오는 중...</p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="mx-auto max-w-md px-6 py-24 text-center">
        <p className="font-serif-kr text-text-soft">
          편지를 불러오지 못했습니다.
        </p>
        <p className="mt-2 text-xs text-text-soft/60">{errorMessage}</p>
      </div>
    );
  }

  if (letters.length === 0) {
    return (
      <div className="px-6 py-24 text-center">
        <p className="font-serif-kr text-text-soft">
          아직 도착한 편지가 없습니다.
        </p>
      </div>
    );
  }

  const isOpening = phase === "opening";
  const burstCount = Math.min(BURST_COUNT, letters.length);

  return (
    <>
      <section
        ref={stageRef}
        aria-label="편지 봉투"
        className="relative flex min-h-[calc(100svh-4rem)] scroll-mt-16 flex-col items-center overflow-x-clip px-4 pb-32 pt-[clamp(120px,18svh,180px)] sm:px-6 sm:pt-[clamp(130px,19svh,260px)]"
      >
        <LetterEnvelope
          phase={phase}
          reducedMotion={prefersReducedMotion}
          mouthRef={mouthRef}
          onOpen={handleOpenEnvelope}
        />

        {phase !== "sealed" && (
          <div
            className={`mx-auto mt-6 grid w-full max-w-5xl grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 ${
              isOpening ? "pointer-events-none" : ""
            }`}
          >
            {letters.map((letter, i) => {
              const card = (
                <LetterCard
                  letter={letter}
                  animateIn={false}
                  isActive={activeId !== null && originId === letter.id}
                  onOpen={() => openLetter(letter.id)}
                />
              );
              if (prefersReducedMotion) return <div key={letter.id}>{card}</div>;
              if (i < burstCount) {
                return (
                  <LetterBurstSlot key={letter.id} index={i} mouthRef={mouthRef}>
                    {card}
                  </LetterBurstSlot>
                );
              }
              // 7번째 이후 편지는 봉투 연출이 끝날 무렵 목록에 조용히 이어서 나타난다.
              return (
                <motion.div
                  key={letter.id}
                  initial={isOpening ? { opacity: 0, y: 16 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: ENVELOPE_REVEAL_TOTAL - 0.4, duration: 0.6, ease: "easeOut" }}
                >
                  {card}
                </motion.div>
              );
            })}
          </div>
        )}
      </section>

      <LetterModal
        letter={activeLetter}
        layoutId={originId ? `letter-envelope-${originId}` : undefined}
        position={activeLetter ? { index: activeIndex, total: letters.length } : undefined}
        onPrev={activeIndex > 0 ? () => showSibling(-1) : undefined}
        onNext={activeIndex >= 0 && activeIndex < letters.length - 1 ? () => showSibling(1) : undefined}
        onClose={() => setActiveId(null)}
        onUpdated={handleLetterUpdated}
        onDeleted={handleLetterDeleted}
      />
      <StatusToast message={statusMessage} onDismiss={() => setStatusMessage(null)} />
    </>
  );
}
