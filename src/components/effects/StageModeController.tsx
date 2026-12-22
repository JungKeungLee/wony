"use client";

import { useEffect } from "react";
import { useSiteMode } from "@/context/SiteModeContext";
import { useSitePathname } from "@/lib/useSitePathname";
import { readStageMode } from "@/lib/stageMode";

/** 마우스를 이 시간 동안 움직이지 않으면 무대 모드에서 커서를 숨긴다. */
const CURSOR_IDLE_MS = 2500;

/**
 * 무대 모드(?stage=1)를 켠 화면에서만 <html>에 data-stage를 붙인다 - 글자 확대와 커서 숨김은
 * globals.css가 이 속성으로 처리한다. 화면에는 아무것도 그리지 않는다.
 */
export default function StageModeController() {
  const { isContributeMode } = useSiteMode();
  const pathname = useSitePathname();

  useEffect(() => {
    const root = document.documentElement;
    if (isContributeMode || !readStageMode()) {
      delete root.dataset.stage;
      delete root.dataset.cursorIdle;
      return;
    }
    root.dataset.stage = "1";

    let timer: number | null = null;
    const markActive = () => {
      delete root.dataset.cursorIdle;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => (root.dataset.cursorIdle = "1"), CURSOR_IDLE_MS);
    };
    markActive();
    window.addEventListener("pointermove", markActive, { passive: true });
    window.addEventListener("pointerdown", markActive, { passive: true });
    return () => {
      window.removeEventListener("pointermove", markActive);
      window.removeEventListener("pointerdown", markActive);
      if (timer !== null) window.clearTimeout(timer);
      delete root.dataset.cursorIdle;
    };
  }, [isContributeMode, pathname]);

  return null;
}
