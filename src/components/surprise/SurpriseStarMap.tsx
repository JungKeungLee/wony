"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { HIDDEN_PEOPLE_SCENES } from "@/data/hiddenPeople";
import { GALAXY_MO, GALAXY_PC, PersonFace } from "./SurprisePeople";
import { useStarFieldCover } from "@/components/effects/StarField";

/**
 * 히든 페이지 "함께 빛난 우리의 별들" - 오프닝 연출 마지막 은하수(SurprisePeople)와 같은 명단·같은 자리·같은 띠 모양으로
 * 함께한 사람 수만큼 별을 다시 띄우고, 별 하나를 누르면 그 별이 상징하는 방송인의 프로필과 닉네임을 보여준다.
 * [모든 별 보기]로 전원을 장면(꾸한성·콘텐츠)별로 따로 감상할 수 있다. 인원수는 명단에서 자동으로 센다.
 * - 별은 이미지 없이 빛점으로만 그린다. 프로필 이미지는 별을 누르거나 전체 보기를 열 때만 받는다.
 * - 반짝임은 opacity 키프레임(합성 스레드)만 쓰고, 화면 밖에 있을 때는 멈춘다.
 * - 무대 모드 자동 스크롤 중에 별을 누르거나 전체 보기를 열면 onInteract로 자동 스크롤을 멈춘다(재개는 진행자가).
 */

type StarPerson = { name: string; image: string | null; group: string };
const PEOPLE: StarPerson[] = HIDDEN_PEOPLE_SCENES.flatMap((scene) =>
  scene.people.map((p) => ({ ...p, group: scene.subtitle }))
);

function seeded(i: number, n: number) {
  const v = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453;
  return v - Math.floor(v);
}
const TWINKLE = PEOPLE.map((_, i) => ({ delay: seeded(i, 21) * 5, dur: 3.2 + seeded(i, 22) * 3.6 }));

interface SurpriseStarMapProps {
  onInteract?: () => void;
}

export default function SurpriseStarMap({ onInteract }: SurpriseStarMapProps) {
  const reduced = useReducedMotion() ?? false;
  const [selected, setSelected] = useState<number | null>(null);
  const [allOpen, setAllOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // 화면에 보일 때만 반짝인다.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: "120px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  function select(i: number) {
    onInteract?.();
    setSelected((cur) => (cur === i ? null : i));
  }

  function openAll() {
    onInteract?.();
    setAllOpen(true);
  }

  const person = selected === null ? null : PEOPLE[selected];

  return (
    <section className="relative flex flex-col items-center gap-7 overflow-hidden px-4 py-20 text-center sm:gap-9 sm:py-28">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-10% 0px" }}
        transition={{ duration: reduced ? 0.3 : 1.1, ease: "easeOut" }}
        className="flex flex-col items-center gap-3"
      >
        <span className="font-display text-[10px] tracking-[0.5em] text-star/80 sm:text-xs">WITH US IN 2026</span>
        <h2 className="caption-legible break-keep font-serif-kr text-xl text-text sm:text-3xl">함께 빛난 우리의 별들</h2>
        <p className="break-keep font-serif-kr text-xs leading-relaxed text-text-soft sm:text-sm">
          별 하나하나가 2026년을 워니와 함께한 한 사람입니다.
          <br />
          별을 눌러 그 이름을 만나 보세요.
        </p>
      </motion.div>

      <div ref={boxRef} className={`sm-box relative ${visible ? "is-visible" : ""}`}>
        <div aria-hidden className="pp-gband is-on" />
        {PEOPLE.map((p, i) => {
          const [x, y] = GALAXY_PC[i];
          const [mx, my] = GALAXY_MO[i];
          return (
            <button
              key={p.name}
              type="button"
              onClick={() => select(i)}
              aria-label={`${p.name} · ${p.group}`}
              aria-pressed={selected === i}
              className={`sm-star ${selected === i ? "is-selected" : ""}`}
              style={
                {
                  "--gx": `${x}%`,
                  "--gy": `${y}%`,
                  "--mx": `${mx}%`,
                  "--my": `${my}%`,
                  animationDelay: `${TWINKLE[i].delay}s`,
                  animationDuration: `${TWINKLE[i].dur}s`,
                } as CSSProperties
              }
            >
              <span className="sm-core" />
            </button>
          );
        })}
      </div>

      {/* 고른 별의 사람 - 자리 높이를 고정해 아래 내용이 밀리지 않게 한다. */}
      <div className="flex h-[10.5rem] items-start justify-center sm:h-[11.5rem]" aria-live="polite">
        <AnimatePresence mode="wait">
          {person ? (
            <motion.div
              key={person.name}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.2 } }}
              transition={{ duration: reduced ? 0.15 : 0.5, ease: "easeOut" }}
              className="sm-card flex flex-col items-center gap-3"
            >
              <PersonFace person={person} />
              <div className="flex flex-col items-center gap-1">
                <span className="pp-name">{person.name}</span>
                <span className="font-serif-kr text-[11px] tracking-[0.12em] text-text-soft/80">{person.group}</span>
              </div>
            </motion.div>
          ) : (
            <motion.p
              key="hint"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="pt-6 font-display text-[10px] tracking-[0.4em] text-text-soft/60"
            >
              ✦ TAP A STAR ✦
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <button
        type="button"
        onClick={openAll}
        className="border border-star/40 px-8 py-3 font-serif-kr text-sm tracking-[0.15em] text-text transition-colors hover:border-star hover:text-star"
      >
        모든 별 보기 ✦
      </button>

      {allOpen && <AllPeople onClose={() => setAllOpen(false)} />}
    </section>
  );
}

/** 전체 보기 - 장면(꾸한성·콘텐츠)별로 얼굴과 이름을 모아 보여준다. 이미지는 보일 때 받는다(loading="lazy"). */
function AllPeople({ onClose }: { onClose: () => void }) {
  // 불투명한 전체 화면이 덮는 동안 뒤의 배경 별 캔버스 그리기를 멈춘다(보이지 않는 매 프레임 그리기 제거).
  useStarFieldCover(true);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const prevOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    closeRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="함께 빛난 우리의 별들"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35 }}
      className="fixed inset-0 z-[80] overflow-y-auto overscroll-contain bg-[#04050b] px-4 pb-20 text-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sticky top-0 z-10 -mx-4 flex items-center justify-between bg-[#04050b] px-4 py-4 sm:px-8">
        <span className="font-display text-[10px] tracking-[0.45em] text-star/80 sm:text-xs">WITH US IN 2026 · {PEOPLE.length}</span>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="border border-white/15 px-3 py-1.5 text-[11px] tracking-[0.15em] text-text-soft transition-colors hover:border-star hover:text-star"
        >
          닫기 ✕
        </button>
      </div>
      <div className="mx-auto flex max-w-[1100px] flex-col gap-14 pt-6 sm:gap-16">
        {HIDDEN_PEOPLE_SCENES.map((scene) => (
          <section key={`${scene.title}-${scene.subtitle}`} className="flex flex-col items-center gap-6">
            <div className="flex flex-col items-center gap-1.5">
              <span className="font-display text-[10px] tracking-[0.45em] text-star/80 sm:text-xs">{scene.title}</span>
              <p className="break-keep font-serif-kr text-sm text-text-soft sm:text-base">{scene.subtitle}</p>
            </div>
            <ul className="sm-grid">
              {scene.people.map((p) => (
                <li key={p.name} className="flex flex-col items-center gap-2">
                  <PersonFace person={p} lazy />
                  <span className="pp-name sm-grid-name">{p.name}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </motion.div>
  );
}
