"use client";

/**
 * [기존 운영 연출] 미리보기 쿠키가 없는 방문자에게 보여주는 편지 봉투 연출(커밋 0c854ec 그대로).
 * 새 4.5초 연출은 LetterGrid.tsx(미리보기 전용) - 정식 공개 때 이 파일들(*Legacy)을 정리하면 된다.
 */

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { animate } from "framer-motion";
import { ENVELOPE_TIMING } from "./LetterEnvelopeLegacy";

/** 편지마다 조금씩 다른 튀어나오는 방향(-1 왼쪽 ~ 1 오른쪽), 높이, 회전 각도. */
const SIDE = [-1, 0.85, -0.45, 0.55, -0.8, 0.3];
const POP = [210, 170, 235, 190, 220, 180];
const PEAK_ROTATE = [-18, 15, -9, 21, -14, 11];
/** 자리 잡은 뒤에도 살짝 흩어진 느낌만 남기는 작은 기울기 - 읽기에는 방해되지 않는다. */
const FINAL_ROTATE = [-1.6, 1.2, -0.8, 1.8, -1.3, 0.9];

/** 고정 메뉴(높이 64px) 아래로만 튀어 오르게 하는 여백. */
const TOP_SAFE_AREA = 76;

interface LetterBurstSlotProps {
  index: number;
  mouthRef: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}

/**
 * 그리드의 실제 편지 칸을 감싸, 봉투 입구에서 출발해 위로 튀어 올랐다가 천천히 떨어져
 * 제자리에 놓이게 한다. 출발 시점에 입구와 칸의 위치를 재므로 스크롤 중이어도 어긋나지 않는다.
 * 위로 튀는 구간은 짧고 빠르게, 떨어지는 구간은 길고 부드럽게 잡았다.
 */
export default function LetterBurstSlot({ index, mouthRef, children }: LetterBurstSlotProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let controls: { stop: () => void } | undefined;
    const t = ENVELOPE_TIMING;

    const timer = window.setTimeout(() => {
      const mouth = mouthRef.current?.getBoundingClientRect();
      if (!mouth) {
        el.style.opacity = "1";
        return;
      }
      const box = el.getBoundingClientRect();
      const isNarrow = window.innerWidth < 640;
      const peakScale = isNarrow ? 0.8 : 0.92;

      const dx = mouth.left + mouth.width / 2 - (box.left + box.width / 2);
      const dy = mouth.top - (box.top + box.height / 2);
      // 좌우로 퍼지는 폭은 화면 폭에 맞춰 줄여 모바일에서도 화면 밖으로 나가지 않게 한다.
      const spread = Math.min(window.innerWidth * 0.2, 230) * SIDE[index];
      // 최고점에서도 편지 윗변이 메뉴 아래에 머물도록 높이를 제한한다.
      const maxPop = mouth.top - TOP_SAFE_AREA - (box.height * peakScale) / 2;
      const pop = Math.max(40, Math.min(POP[index] * (isNarrow ? 0.7 : 1), maxPop));

      controls = animate(
        el,
        {
          x: [dx, dx + spread, 0],
          y: [dy, dy - pop, 0],
          rotate: [0, PEAK_ROTATE[index], FINAL_ROTATE[index]],
          scale: [0.35, peakScale, 1],
          opacity: [0, 1, 1],
        },
        {
          duration: t.flight,
          times: [0, 0.27, 1],
          ease: [
            [0.12, 0.9, 0.3, 1],
            [0.45, 0, 0.2, 1],
          ],
        }
      );
    }, (t.launchStart + index * t.stagger) * 1000);

    return () => {
      window.clearTimeout(timer);
      controls?.stop();
    };
  }, [index, mouthRef]);

  return (
    <div ref={ref} style={{ opacity: 0 }} className="relative will-change-transform">
      {children}
    </div>
  );
}
