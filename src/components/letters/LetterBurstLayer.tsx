"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";
import { animate, motion } from "framer-motion";
import type { Letter } from "@/lib/types";
import LetterCard from "./LetterCard";
import LetterEnvelope from "./LetterEnvelope";

/**
 * 봉투 개봉 연출 타이밍(초, 봉인을 누른 순간부터). 전체 약 4.5초(편지 15장 기준).
 * 움찔(0~0.28) -> 덮개 열림(0.24~)
 * -> 금빛이 FLASH_SPREAD 동안 화면 가장자리까지 번지고, 편지 전부가 힘 있게 튀어나와 가장자리로 갈수록
 *    감속하며 화면 밖으로(발사 시작부터 약 1.5초) -> 봉투 사라짐
 * -> 마지막 편지가 나간 뒤 LINGER 동안 금빛만 은은하게 남음
 * -> 편지가 가장자리에서 돌아와 차례로 착지(약 1.8초), 그동안 금빛은 서서히 걷힘.
 */
const FLASH_AT = 0.34;
const FLASH_SPREAD = 0.7;
/** 번진 뒤 편지가 돌아올 때까지 남는 은은한 금빛의 밝기. */
const FLASH_GLOW = 0.38;
const FLASH_FADE = 0.9;
const LAUNCH_AT = 0.36;
const OUT_DURATION = 1.4;
const ENVELOPE_FADE_AT = 0.44;
/** 비행이 끝나기 조금 전(감속 꼬리)에 편지가 이미 화면을 벗어나므로, 실제 여운은 이 값 + 약 0.3초(=약 0.8초)다. */
const LINGER = 0.5;
const RETURN_DURATION = 1.3;
/** 편지가 많아도 발사·착지 시간차의 전체 폭은 이 안에서 끝낸다. */
const LAUNCH_SPREAD_MAX = 0.28;
const RETURN_SPREAD_MAX = 0.6;
const LAUNCH_STAGGER_MAX = 0.02;
const RETURN_STAGGER_MAX = 0.043;

function staggerOf(count: number, perItem: number, spreadMax: number) {
  return count > 1 ? Math.min(perItem, spreadMax / (count - 1)) : 0;
}

/** 마지막 편지가 화면 밖으로 나간 뒤 금빛 여운을 거쳐 복귀가 시작되는 시점. */
function returnStartAt(count: number) {
  const lastOut = LAUNCH_AT + staggerOf(count, LAUNCH_STAGGER_MAX, LAUNCH_SPREAD_MAX) * Math.max(0, count - 1) + OUT_DURATION;
  return lastOut + LINGER;
}

/** 위쪽과 양옆(왼쪽 -175° ~ 오른쪽 -5°)으로 퍼지는 발사 각도 범위. */
const ANGLE_FROM = -175;
const ANGLE_SPAN = 170;
const GOLDEN = 0.6180339887;

export interface BurstOrigin {
  /** 누른 순간 봉투가 있던 화면 위치 - 개봉 중인 봉투를 그 자리에 그린다. */
  envelope: { top: number; left: number; width: number };
  /** 봉투 입구(편지와 빛이 터져 나오는 지점)의 화면 좌표. */
  mouth: { x: number; y: number };
}

interface LetterBurstLayerProps {
  letters: Letter[];
  origin: BurstOrigin;
  /** 실제 목록의 카드 칸들 - 최종 위치를 그대로 유지한 채 착지하는 순간에만 보이게 된다. */
  slotRefs: RefObject<(HTMLDivElement | null)[]>;
  onComplete: () => void;
}

export function burstTotalDuration(count: number) {
  return returnStartAt(count) + staggerOf(count, RETURN_STAGGER_MAX, RETURN_SPREAD_MAX) * Math.max(0, count - 1) + RETURN_DURATION;
}

/**
 * 화면 전체를 덮는 애니메이션 레이어. 실제 목록은 손대지 않고, 같은 LetterCard로 만든 "날아가는
 * 편지"만 이 레이어에서 움직인다. 날아간 편지가 화면 밖으로 나가도 레이어가 잘라내므로
 * 페이지가 가로로 밀리지 않고, 연출 중 스크롤하면 레이어가 따라 움직여 착지 위치가 어긋나지 않는다.
 */
export default function LetterBurstLayer({ letters, origin, slotRefs, onComplete }: LetterBurstLayerProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const ghostRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dummyMouthRef = useRef<HTMLDivElement>(null);
  const onCompleteRef = useRef(onComplete);

  useLayoutEffect(() => {
    onCompleteRef.current = onComplete;
  });

  useLayoutEffect(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const { x: mx, y: my } = origin.mouth;
    const startScrollX = window.scrollX;
    const startScrollY = window.scrollY;
    const stops: (() => void)[] = [];
    const count = letters.length;
    const launchStagger = staggerOf(count, LAUNCH_STAGGER_MAX, LAUNCH_SPREAD_MAX);
    const returnStagger = staggerOf(count, RETURN_STAGGER_MAX, RETURN_SPREAD_MAX);
    const returnAt = returnStartAt(count);
    const timers: number[] = [];
    let cancelled = false;

    // 연출 중 사용자가 스크롤하면 날아가는 편지 레이어도 함께 옮겨 실제 칸에 정확히 내려앉게 한다.
    function followScroll() {
      if (trackRef.current) {
        trackRef.current.style.transform = `translate(${startScrollX - window.scrollX}px, ${startScrollY - window.scrollY}px)`;
      }
    }
    window.addEventListener("scroll", followScroll, { passive: true });

    // 금빛 폭발: 입구에서 화면 모서리까지 닿는 크기로 한 번 확 번졌다가 곧바로 잦아든다.
    const flash = flashRef.current;
    if (flash) {
      const reach = Math.max(Math.hypot(mx, my), Math.hypot(vw - mx, my), Math.hypot(mx, vh - my), Math.hypot(vw - mx, vh - my));
      const size = reach * 2.2;
      Object.assign(flash.style, {
        width: `${size}px`,
        height: `${size}px`,
        left: `${mx - size / 2}px`,
        top: `${my - size / 2}px`,
      });
      // 퍼짐: 가장자리까지 FLASH_SPREAD에 걸쳐 번진다(처음엔 빠르게, 끝으로 갈수록 천천히).
      const spread = animate(flash, { scale: [0.04, 1] }, { delay: FLASH_AT, duration: FLASH_SPREAD, ease: [0.15, 0.7, 0.3, 1] });
      // 밝기: 번지는 동안 가장 밝아졌다가 은은한 금빛으로 가라앉아 남고, 편지가 돌아오기 시작하면 서서히 걷힌다.
      const total = returnAt + FLASH_FADE - FLASH_AT;
      const at = (sec: number) => Math.min(1, Math.max(0, (sec - FLASH_AT) / total));
      const glow = animate(
        flash,
        { opacity: [0, 1, FLASH_GLOW, FLASH_GLOW, 0] },
        {
          delay: FLASH_AT,
          duration: total,
          times: [0, at(FLASH_AT + FLASH_SPREAD * 0.55), at(FLASH_AT + FLASH_SPREAD + 0.6), at(returnAt), 1],
          ease: [[0.2, 0.8, 0.3, 1], [0.4, 0, 0.4, 1], "linear", [0.4, 0, 0.6, 1]],
        }
      );
      stops.push(() => spread.stop(), () => glow.stop());
    }

    const slots = slotRefs.current ?? [];
    letters.forEach((_, i) => {
      const ghost = ghostRefs.current[i];
      const slot = slots[i];
      if (!ghost || !slot) {
        if (slot) slot.style.opacity = "1";
        return;
      }
      const rect = slot.getBoundingClientRect();
      Object.assign(ghost.style, {
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      });
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      // 편지마다 다른 방향 - 이웃한 편지끼리 겹치지 않게 황금비로 각도를 흩뿌린다.
      const angle = ((ANGLE_FROM + ANGLE_SPAN * ((i * GOLDEN) % 1)) * Math.PI) / 180;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      // 카드가 기울어져도 완전히 화면 밖으로 사라지는 바로 그 지점까지 날린다 - 감속하며 가장자리를
      // 빠져나가는 순간이 비행의 끝과 맞아, 마지막 편지가 나간 시점부터 여운(LINGER)을 정확히 잴 수 있다.
      const margin = Math.hypot(rect.width, rect.height) / 2 + 2;
      const tx = dx > 0 ? (vw + margin - mx) / dx : dx < 0 ? (-margin - mx) / dx : Infinity;
      const ty = dy < 0 ? (-margin - my) / dy : dy > 0 ? (vh + margin - my) / dy : Infinity;
      const t = Math.min(tx, ty);
      const outX = mx + dx * t - cx;
      const outY = my + dy * t - cy;
      const spin = (i % 2 === 0 ? 1 : -1) * (160 + ((i * 47) % 200));

      const launchDelay = LAUNCH_AT + i * launchStagger;
      const returnDelay = returnAt + i * returnStagger;

      const out = animate(
        ghost,
        {
          x: [mx - cx, outX],
          y: [my - cy, outY],
          rotate: [0, spin],
          scale: [0.3, 1],
        },
        { delay: launchDelay, duration: OUT_DURATION, ease: [0.2, 0.75, 0.55, 1] }
      );
      // 입구를 벗어나는 순간 바로 또렷하게 보이도록 투명도는 짧게 따로 올린다.
      const appear = animate(ghost, { opacity: [0, 1] }, { delay: launchDelay, duration: 0.12, ease: "easeOut" });
      stops.push(() => out.stop(), () => appear.stop());

      out.then(() => {
        if (cancelled) return;
        // 날아간 가장자리 쪽에서 다시 들어와, 칸 바로 위에서 속도를 줄이며 살포시 내려앉는다.
        const back = animate(
          ghost,
          {
            x: [outX, 0, 0],
            y: [outY, -18, 0],
            rotate: [spin * 0.25, (i % 2 === 0 ? -1 : 1) * 4, 0],
          },
          {
            delay: Math.max(0, returnDelay - launchDelay - OUT_DURATION),
            duration: RETURN_DURATION,
            times: [0, 0.7, 1],
            ease: [[0.3, 0.45, 0.55, 1], [0.25, 0.1, 0.15, 1]],
          }
        );
        stops.push(() => back.stop());
        back.then(() => {
          if (cancelled) return;
          // 날아온 편지와 실제 카드가 같은 자리·같은 모양이므로 바꿔치기가 보이지 않는다.
          slot.style.opacity = "1";
          ghost.style.opacity = "0";
        });
      });
    });

    timers.push(window.setTimeout(() => onCompleteRef.current(), burstTotalDuration(letters.length) * 1000 + 60));

    return () => {
      cancelled = true;
      window.removeEventListener("scroll", followScroll);
      timers.forEach((id) => window.clearTimeout(id));
      stops.forEach((stop) => stop());
    };
    // 개봉은 한 번만 실행되는 연출이라, 시작 시점의 편지·위치로 고정한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div aria-hidden inert className="pointer-events-none fixed inset-0 z-[45] overflow-hidden">
      {/* 개봉 중인 봉투 - 누른 자리에서 움찔·개봉한 뒤 편지가 빠져나가는 순간 사라진다. */}
      <motion.div
        className="absolute"
        style={{ top: origin.envelope.top, left: origin.envelope.left, width: origin.envelope.width }}
        initial={{ opacity: 1, scale: 1 }}
        animate={{ opacity: 0, scale: 1.12 }}
        transition={{ delay: ENVELOPE_FADE_AT, duration: 0.26, ease: "easeIn" }}
      >
        <LetterEnvelope phase="opening" reducedMotion={false} mouthRef={dummyMouthRef} onOpen={() => {}} />
      </motion.div>

      <div ref={trackRef} className="absolute inset-0">
        {letters.map((letter, i) => (
          <div
            key={letter.id}
            ref={(el) => {
              ghostRefs.current[i] = el;
            }}
            className="absolute left-0 top-0 opacity-0 will-change-transform"
          >
            <LetterCard letter={letter} animateIn={false} sharedLayout={false} isActive={false} onOpen={() => {}} />
          </div>
        ))}
      </div>

      <div
        ref={flashRef}
        className="absolute rounded-full opacity-0"
        style={{
          mixBlendMode: "screen",
          background:
            "radial-gradient(circle, rgba(255,248,220,1) 0%, rgba(255,224,150,0.92) 22%, rgba(255,200,100,0.6) 48%, rgba(255,184,80,0.28) 72%, rgba(255,176,70,0.08) 90%, transparent 100%)",
        }}
      />
    </div>,
    document.body
  );
}
