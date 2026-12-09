"use client";

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

/** 페이지를 실제로 넘기기 전, 문구를 보여주며 머무는 시간. */
const HOLD_MS = 900;
/** 오버레이 자체의 fade in/out 시간. */
const FADE_S = 0.25;
/** 새 페이지가 이 시간 안에 그려지지 않아도(느린 네트워크 등) 오버레이는 걷는다. */
const MAX_WAIT_MS = 4000;
/** 이 시간 안에 새 페이지가 오지 않으면 이동이 취소된 것으로 보고, 이후 경로 변경(뒤로가기 등)에는 관여하지 않는다. */
const LEAVE_EXPIRE_MS = 10000;

/**
 * 다음 페이지의 스크롤을 맨 위로 즉시 옮긴다. 사이트 전체가 html { scroll-behavior: smooth }라서
 * 라우터에 맡기면 새 페이지가 이전 페이지의 아래 위치에서 그려진 뒤 위로 부드럽게 올라가고, 그 사이
 * 지나가는 중간 섹션의 등장 효과·카운트업이 먼저 실행된다. behavior: "instant"는 CSS의 smooth 설정을
 * 이 호출에만 무시한다(일반 휠·터치 스크롤, 앵커 이동에는 영향이 없다).
 */
function jumpToTop() {
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
}

interface CinematicTransitionContextValue {
  /** href로 이동하기 전 짧은 전환 문구를 보여준다("다음 이야기" 버튼 전용 - 상단
   * Navigation의 자유 이동은 이 함수를 거치지 않고 그대로 즉시 이동한다). */
  navigate: (href: string, phrase: string) => void;
}

const CinematicTransitionContext = createContext<CinematicTransitionContextValue | null>(null);

/**
 * WONY 정식 사이트의 "챕터"형 페이지 전환(HOME → TIMELINE → ... → VIDEO) 전용 연출.
 * NextChapter 버튼이 이 Provider의 navigate()를 호출하면: 짙은 배경 위에 짧은
 * 문구가 fade-in → 잠시 머묾 → 실제 라우터 이동 → 오버레이 fade-out, 전체
 * 0.8~1.3초 안팎으로 끝낸다. prefers-reduced-motion이면 연출 없이 곧장 이동한다.
 */
export function CinematicTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const prefersReducedMotion = useReducedMotion();
  const [phrase, setPhrase] = useState<string | null>(null);
  const timeoutsRef = useRef<number[]>([]);
  /** '다음 페이지'로 이동을 시작한 순간의 경로. 이 값이 있을 때만 새 페이지를 맨 위로 옮긴다. */
  const leavingPathRef = useRef<string | null>(null);

  // 새 페이지가 DOM에 들어간 직후, 화면에 그려지기 전(레이아웃 effect)에 맨 위로 옮긴다.
  //  - 등장 효과·카운트업의 화면 진입 판단(IntersectionObserver)은 그 뒤에 이뤄지므로 첫 화면만 시작되고,
  //    중간 섹션은 직접 스크롤해 화면에 들어올 때 시작된다.
  //  - 이전 페이지의 스크롤은 건드리지 않으므로 브라우저가 기억하는 위치(뒤로가기 복원)는 그대로다.
  //  - 뒤로가기/앞으로가기·상단 메뉴 이동은 leavingPathRef가 비어 있어 여기서 아무것도 하지 않는다.
  useLayoutEffect(() => {
    if (leavingPathRef.current === null || pathname === leavingPathRef.current) return;
    leavingPathRef.current = null;
    jumpToTop();
    timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    timeoutsRef.current = [];
    setPhrase(null);
  }, [pathname]);

  const navigate = useCallback(
    (href: string, transitionPhrase: string) => {
      timeoutsRef.current.forEach((id) => window.clearTimeout(id));
      timeoutsRef.current = [];

      // 라우터의 자동(부드러운) 맨 위 이동은 끄고, 새 페이지가 그려지기 전에 직접 즉시 옮긴다.
      if (prefersReducedMotion) {
        leavingPathRef.current = pathname;
        router.push(href, { scroll: false });
        timeoutsRef.current.push(window.setTimeout(() => (leavingPathRef.current = null), LEAVE_EXPIRE_MS));
        return;
      }

      setPhrase(transitionPhrase);
      const holdTimer = window.setTimeout(() => {
        // 오버레이가 화면을 다 덮은 뒤 이동한다. 새 페이지가 들어오면 위 레이아웃 effect가 맨 위로
        // 옮기고 오버레이를 걷는다.
        leavingPathRef.current = pathname;
        router.push(href, { scroll: false });
        // 새 페이지가 늦게 오면 오버레이만 먼저 걷고, 맨 위 이동은 조금 더(LEAVE_EXPIRE_MS) 기다린다.
        const clearTimer = window.setTimeout(() => setPhrase(null), MAX_WAIT_MS);
        const expireTimer = window.setTimeout(() => (leavingPathRef.current = null), LEAVE_EXPIRE_MS);
        timeoutsRef.current.push(clearTimer, expireTimer);
      }, HOLD_MS);
      timeoutsRef.current.push(holdTimer);
    },
    [router, pathname, prefersReducedMotion]
  );

  const value = useMemo<CinematicTransitionContextValue>(() => ({ navigate }), [navigate]);

  return (
    <CinematicTransitionContext.Provider value={value}>
      {children}
      <AnimatePresence>
        {phrase && (
          <motion.div
            key="cinematic-transition"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: FADE_S, ease: "easeInOut" }}
            aria-hidden
            data-cinematic-transition
            className="fixed inset-0 z-[98] flex items-center justify-center bg-bg/97"
          >
            <span className="absolute left-[28%] top-[32%] text-xs text-star/30">✦</span>
            <span className="absolute right-[26%] bottom-[30%] text-[10px] text-star/20">✦</span>
            <motion.p
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.15, ease: "easeOut" }}
              className="font-serif-kr max-w-xs px-6 text-center text-sm italic leading-relaxed text-text-soft sm:text-base"
            >
              {phrase}
            </motion.p>
          </motion.div>
        )}
      </AnimatePresence>
    </CinematicTransitionContext.Provider>
  );
}

export function useCinematicTransition() {
  const ctx = useContext(CinematicTransitionContext);
  if (!ctx) {
    throw new Error("useCinematicTransition은 CinematicTransitionProvider 내부에서만 사용할 수 있습니다.");
  }
  return ctx;
}
