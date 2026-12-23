"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSitePathname } from "@/lib/useSitePathname";
import { AnimatePresence, motion } from "framer-motion";
import { NAV_ITEMS } from "@/lib/constants";
import { useSiteMode } from "@/context/SiteModeContext";
import MusicToggle from "./MusicToggle";

interface NavigationProps {
  /** 초 단위. 0보다 크면 해당 시간만큼 대기했다가 부드럽게 페이드인한다. */
  revealDelay?: number;
}

/** contribute 모드에서 Navigation에 남겨둘 메뉴 라벨만 - 나머지(HOME/TIMELINE/
 * ARCHIVE/STATISTICS)는 완전히 숨긴다. CONCERT는 페이지 자체가 임시
 * 비활성화(주석 처리)돼 있어 여기서도 뺐다 - 다시 열 때 함께 되돌리면 된다. */
const CONTRIBUTE_VISIBLE_LABELS = new Set(["LETTER", "FAN ART", "VIDEO" /* , "CONCERT" */]);

export default function Navigation({ revealDelay = 0 }: NavigationProps) {
  const [isOpen, setIsOpen] = useState(false);
  const pathname = useSitePathname();
  const { isContributeMode } = useSiteMode();

  /** 메인 첫 화면 위(맨 위)에서는 메뉴 띠 없이 사진 위에 메뉴만 띄운다 - 조금이라도 내려가면 띠가 나타난다. */
  const isHome = pathname === "/";
  const [atTop, setAtTop] = useState(true);
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !isHome) return;
    // 스크롤 이벤트 대신 맨 위 80px 표식이 화면에 보이는지만 지켜본다(매 프레임 측정 없음).
    const io = new IntersectionObserver(([entry]) => setAtTop(entry.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [isHome]);
  const transparent = isHome && atTop && !isOpen;

  const navItems = isContributeMode
    ? NAV_ITEMS.filter((item) => CONTRIBUTE_VISIBLE_LABELS.has(item.label))
    : NAV_ITEMS;

  return (
    <>
    {isHome && <div ref={sentinelRef} aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-20" />}
    <motion.header
      initial={revealDelay > 0 ? { opacity: 0, y: -10 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.9, delay: revealDelay, ease: "easeOut" }}
      className="fixed inset-x-0 top-0 z-40"
    >
      {/* 메뉴 띠 - 투명할 때는 흐림 효과 자체를 빼서(투명도 0으로 두지 않고) 비용도 없앤다. */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${transparent ? "opacity-0" : "bg-bg/70 opacity-100 backdrop-blur-md"}`}
      />
      {/* 사진 위에 뜬 메뉴 글자가 밝은 하늘에서도 읽히도록 위쪽만 아주 옅게 어둡게. */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-bg/45 to-transparent transition-opacity duration-500 ${transparent ? "opacity-100" : "opacity-0"}`}
      />
      {/* 메뉴 띠 아래를 부드럽게 이어, 배경 빛 위에 띠의 아래 경계선이 딱 끊겨 보이지 않게 한다. */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-x-0 top-full h-12 bg-gradient-to-b from-bg/55 to-transparent transition-opacity duration-500 ${transparent ? "opacity-0" : "opacity-100"}`}
      />
      <div className="relative mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link
          href="/"
          className="font-display text-lg tracking-[0.15em] text-text"
          onClick={() => setIsOpen(false)}
        >
          WONY
        </Link>

        <nav className={`hidden items-center gap-8 ${isContributeMode ? "md:flex" : "lg:flex"}`}>
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative text-xs tracking-[0.2em] transition-colors hover:text-text ${
                  active
                    ? "text-text after:absolute after:left-1/2 after:top-full after:mt-1.5 after:h-[3px] after:w-[3px] after:-translate-x-1/2 after:rounded-full after:bg-star after:shadow-[0_0_6px_rgba(255,230,167,0.9)]"
                    : "text-text-soft"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          {!isContributeMode && <MusicToggle className="ml-4" />}
        </nav>

        <button
          type="button"
          aria-label={isOpen ? "메뉴 닫기" : "메뉴 열기"}
          aria-expanded={isOpen}
          onClick={() => setIsOpen((prev) => !prev)}
          className={`flex h-9 w-9 flex-col items-center justify-center gap-1.5 ${isContributeMode ? "md:hidden" : "lg:hidden"}`}
        >
          <span
            className={`h-px w-5 bg-text transition-transform ${
              isOpen ? "translate-y-[3.5px] rotate-45" : ""
            }`}
          />
          <span
            className={`h-px w-5 bg-text transition-transform ${
              isOpen ? "-translate-y-[3.5px] -rotate-45" : ""
            }`}
          />
        </button>
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.nav
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            className={`fixed inset-0 -z-10 flex flex-col justify-center bg-[radial-gradient(ellipse_at_50%_30%,rgba(255,230,167,0.06),transparent_60%),linear-gradient(180deg,rgba(8,11,22,0.985),rgba(8,11,22,0.995))] px-10 ${isContributeMode ? "md:hidden" : "lg:hidden"}`}
          >
            <div className="flex flex-col gap-7">
              {navItems.map((item, i) => {
                const active = pathname === item.href;
                return (
                  <motion.div
                    key={item.href}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: 0.05 + i * 0.04, ease: "easeOut" }}
                  >
                    <Link
                      href={item.href}
                      onClick={() => setIsOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-3 font-display text-xl tracking-[0.18em] ${active ? "text-text" : "text-text-soft"}`}
                    >
                      <span aria-hidden className={`text-[10px] text-star ${active ? "opacity-100" : "opacity-0"}`}>
                        ✦
                      </span>
                      {item.label}
                    </Link>
                  </motion.div>
                );
              })}
              {!isContributeMode && <MusicToggle className="pl-[22px] pt-3" />}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </motion.header>
    </>
  );
}
