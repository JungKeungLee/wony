"use client";

import { useEffect, useRef } from "react";

/**
 * 열려 있는 동안 Esc를 누르면 handler를 부른다. handler는 매 렌더 바뀌어도 되고(최신 것을 쓴다),
 * 리스너는 active가 바뀔 때만 다시 건다.
 */
export function useEscapeKey(active: boolean, handler: () => void) {
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });
  useEffect(() => {
    if (!active) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") handlerRef.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active]);
}

/** 열려 있는 동안 뒤 페이지 스크롤을 막고, 닫히면 원래 값으로 되돌린다(스크롤 위치는 그대로). */
export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [active]);
}
