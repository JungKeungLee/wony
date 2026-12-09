"use client";

import { useEffect, useState, type RefObject } from "react";
import { animate, useInView } from "framer-motion";
import { useInstantMotion } from "@/lib/useInstantMotion";

/**
 * /statistics 아래쪽 카드·차트 숫자의 카운트업 기준. 요소가 화면에 절반 이상 처음 들어온
 * 순간 한 번만 시작한다(IntersectionObserver라 PC 휠과 모바일 터치 스크롤이 같은 기준으로
 * 동작한다). 위아래로 다시 스크롤해도 반복하지 않는다.
 */
export const COUNT_UP_VIEW = { once: true, amount: 0.5 } as const;
const COUNT_UP_DURATION = 1.4;

/**
 * 카운트업 진행도(0 -> 1)를 돌려준다. 모션 줄이기 설정이면 화면에 들어오기 전이라도
 * 처음부터 1(최종 숫자)이다.
 */
export function useCountUpOnView(ref: RefObject<Element | null>, { delay = 0 }: { delay?: number } = {}) {
  const inView = useInView(ref, COUNT_UP_VIEW);
  // 서버 렌더와 첫 하이드레이션은 항상 0으로 맞추고(모션 줄이기 여부는 브라우저에서만 알 수 있다),
  // 마운트 직후부터 모션 줄이기면 최종 숫자를 보여준다.
  const instant = useInstantMotion();
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!inView || instant) return;
    const controls = animate(0, 1, { duration: COUNT_UP_DURATION, delay, ease: "easeOut", onUpdate: setProgress });
    return () => controls.stop();
  }, [inView, instant, delay]);

  return { inView, progress: instant ? 1 : progress };
}

/**
 * 문자열 안의 숫자만 progress 비율만큼 키워서 보여준다. 단위·쉼표·"310:42:07"의 두 자리
 * 분·초 자리수는 그대로 유지한다("37시간 41분 49초" -> "18시간 20분 24초" -> ...).
 * progress가 1이면 원래 문자열을 그대로 돌려준다.
 */
export function countUpText(text: string, progress: number): string {
  if (progress >= 1) return text;
  return text.replace(/\d[\d,]*/g, (token, offset: number) => {
    const target = Number(token.replace(/,/g, ""));
    const current = Math.round(target * progress);
    let out = token.includes(",") ? current.toLocaleString("en-US") : String(current);
    // "07"처럼 앞자리 0이 있거나 ":42"처럼 시각의 분·초 자리면 자리수를 맞춘다.
    if ((token.length > 1 && token[0] === "0") || text[offset - 1] === ":") out = out.padStart(token.length, "0");
    return out;
  });
}
