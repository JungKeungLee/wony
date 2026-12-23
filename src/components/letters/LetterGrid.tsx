"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { fetchApprovedLetters, toErrorMessage } from "@/lib/letters";
import type { Letter } from "@/lib/types";
import LetterCard from "./LetterCard";
import LetterModal from "./LetterModal";
import LetterEnvelope, { type EnvelopePhase } from "./LetterEnvelope";
import LetterBurstLayer, { type BurstOrigin } from "./LetterBurstLayer";
import StatusToast from "@/components/ui/StatusToast";

type Status = "loading" | "success" | "error";

export default function LetterGrid() {
  const [status, setStatus] = useState<Status>("loading");
  const [letters, setLetters] = useState<Letter[]>([]);
  const [errorMessage, setErrorMessage] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  /** 상세 화면을 처음 연 카드 - 좌우로 넘겨도 닫을 때는 이 카드 자리로 돌아간다(shared layout). */
  const [originId, setOriginId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [phase, setPhase] = useState<EnvelopePhase>("sealed");
  /** 개봉 순간 봉투와 입구의 화면 위치 - 개봉 연출 레이어가 여기서 시작한다. */
  const [burstOrigin, setBurstOrigin] = useState<BurstOrigin | null>(null);
  const prefersReducedMotion = useReducedMotion() === true;
  const mouthRef = useRef<HTMLDivElement>(null);
  const envelopeRef = useRef<HTMLDivElement>(null);
  /** 실제 목록의 카드 칸 - 개봉 연출 동안 최종 위치를 지킨 채 숨어 있다가 편지가 내려앉으면 보인다. */
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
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

  /**
   * 봉투 개봉은 한 번만 - 연속 클릭/탭도 ref로 막는다. 페이지는 스크롤하지 않는다.
   * 모션 줄이기면 연출 없이 즉시 목록을 보여준다.
   */
  function handleOpenEnvelope() {
    if (openRequestedRef.current) return;
    openRequestedRef.current = true;
    if (prefersReducedMotion) {
      setPhase("open");
      return;
    }
    const envelope = envelopeRef.current?.getBoundingClientRect();
    const mouth = mouthRef.current?.getBoundingClientRect();
    if (!envelope || !mouth) {
      setPhase("open");
      return;
    }
    setBurstOrigin({
      envelope: { top: envelope.top, left: envelope.left, width: envelope.width },
      mouth: { x: mouth.left + mouth.width / 2, y: mouth.top },
    });
    setPhase("opening");
  }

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

  return (
    <>
      <section
        aria-label="편지 봉투"
        className={`relative flex flex-col items-center overflow-x-clip px-4 pb-32 transition-[min-height] duration-700 ease-out motion-reduce:transition-none sm:px-6 ${
          phase === "sealed" ? "min-h-[calc(100svh-4rem)] justify-center py-16" : "pt-8"
        } ${isOpening ? "min-h-[calc(100svh-4rem)]" : ""} ${phase === "open" ? "min-h-0" : ""}`}
      >
        {phase === "sealed" && (
          <div ref={envelopeRef}>
            <LetterEnvelope
              phase="sealed"
              reducedMotion={prefersReducedMotion}
              mouthRef={mouthRef}
              onOpen={handleOpenEnvelope}
            />
          </div>
        )}

        {phase !== "sealed" && (
          <div
            className={`mx-auto grid w-full max-w-5xl grid-cols-2 gap-x-4 gap-y-5 sm:gap-x-6 sm:gap-y-7 lg:grid-cols-4 ${
              isOpening ? "pointer-events-none" : ""
            }`}
          >
            {letters.map((letter, i) => (
              <div
                key={letter.id}
                ref={(el) => {
                  slotRefs.current[i] = el;
                }}
                // 개봉 연출 중에는 자리만 지키고 숨어 있다가, 날아온 편지가 내려앉는 순간 보인다.
                style={isOpening ? { opacity: 0 } : undefined}
              >
                <LetterCard
                  letter={letter}
                  animateIn={false}
                  isActive={activeId !== null && originId === letter.id}
                  onOpen={() => openLetter(letter.id)}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {isOpening && burstOrigin && (
        <LetterBurstLayer
          letters={letters}
          origin={burstOrigin}
          slotRefs={slotRefs}
          onComplete={() => setPhase("open")}
        />
      )}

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
