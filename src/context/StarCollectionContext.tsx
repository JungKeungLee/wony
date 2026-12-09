"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useHasMounted } from "@/lib/useHasMounted";
import { useSiteMode } from "@/context/SiteModeContext";
import {
  applyLaunchStarReset,
  applyPreviewTestStarReset,
  readSurpriseUnlocked,
  writeSurpriseUnlocked,
  type PreviewTestResetResult,
} from "@/lib/surpriseAccess";

const STARS_STORAGE_KEY = "wony-surprise-stars";

/** 주요 페이지 7개 - 하나씩 숨겨진 별을 배치한다. */
export const ALL_STAR_IDS = [
  "home",
  "timeline",
  "archive",
  "statistics",
  "letter",
  "fanArt",
  "video",
] as const;

export type StarId = (typeof ALL_STAR_IDS)[number];

interface StarCollectionContextValue {
  collectedStars: StarId[];
  isCollected: (id: StarId) => boolean;
  collectStar: (id: StarId) => void;
  isUnlocked: boolean;
  /**
   * 방금 새 조각을 주워 수집 멘트를 보여줘야 하는 순간의 누적 개수(1~6). 7번째는 완료 연출로 바로
   * 이어지므로 null로 둔다. 저장하지 않는 값이라 새로고침하면 다시 뜨지 않는다.
   */
  foundNotice: number | null;
  dismissFoundNotice: () => void;
  /** 방금 7개를 다 모아서 축하 연출을 보여줘야 하는 순간. */
  justUnlocked: boolean;
  dismissJustUnlocked: () => void;
  /** 운영 미리보기(서버에서 검증된 권한)에서만 동작하는 "별 초기화 테스트". 그 외에는 "unavailable". */
  runPreviewTestReset: () => PreviewTestResetResult;
}

const StarCollectionContext = createContext<StarCollectionContextValue | null>(null);

function isStarId(value: unknown): value is StarId {
  return typeof value === "string" && (ALL_STAR_IDS as readonly string[]).includes(value);
}

function readStoredStars(): StarId[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STARS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isStarId);
  } catch {
    return [];
  }
}

function writeStoredStars(stars: StarId[]) {
  try {
    window.localStorage.setItem(STARS_STORAGE_KEY, JSON.stringify(stars));
  } catch {
    // 시크릿 모드 등 localStorage를 쓸 수 없는 환경에서도 이번 세션 안에서는 계속 동작해야 한다.
  }
}

export function StarCollectionProvider({ children }: { children: ReactNode }) {
  const hasMounted = useHasMounted();

  // 서버/최초 클라이언트 렌더는 항상 빈 상태로 맞춰서 hydration mismatch를 피한다.
  // 마운트가 끝난 뒤 첫 렌더에서(렌더 도중 직접, effect 아님) localStorage의 실제 값을
  // 한 번만 채워 넣는다 - "you might not need an effect"가 권장하는 안전한 패턴이다.
  const [collectedStars, setCollectedStars] = useState<StarId[]>([]);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [hasLoadedFromStorage, setHasLoadedFromStorage] = useState(false);

  if (hasMounted && !hasLoadedFromStorage) {
    setHasLoadedFromStorage(true);
    // 정식 공개 1회 초기화(켜져 있을 때만)를 저장값을 읽기 전에 먼저 적용한다.
    applyLaunchStarReset();
    setCollectedStars(readStoredStars());
    setIsUnlocked(readSurpriseUnlocked());
  }

  const [foundNotice, setFoundNotice] = useState<number | null>(null);
  const [justUnlocked, setJustUnlocked] = useState(false);

  const isCollected = useCallback(
    (id: StarId) => collectedStars.includes(id),
    [collectedStars]
  );

  const collectStar = useCallback((id: StarId) => {
    setCollectedStars((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      writeStoredStars(next);

      if (next.length < ALL_STAR_IDS.length) {
        setFoundNotice(next.length);
      } else {
        setFoundNotice(null);
        writeSurpriseUnlocked();
        setIsUnlocked(true);
        setJustUnlocked(true);
      }
      return next;
    });
  }, []);

  const dismissFoundNotice = useCallback(() => setFoundNotice(null), []);
  const dismissJustUnlocked = useCallback(() => setJustUnlocked(false), []);

  const { isPreview } = useSiteMode();
  const runPreviewTestReset = useCallback((): PreviewTestResetResult => {
    if (!isPreview) return "unavailable";
    const result = applyPreviewTestStarReset();
    if (result === "reset") {
      setCollectedStars([]);
      setIsUnlocked(false);
      setFoundNotice(null);
      setJustUnlocked(false);
    }
    return result;
  }, [isPreview]);

  const value = useMemo(
    () => ({
      collectedStars,
      isCollected,
      collectStar,
      isUnlocked,
      foundNotice,
      dismissFoundNotice,
      justUnlocked,
      dismissJustUnlocked,
      runPreviewTestReset,
    }),
    [
      collectedStars,
      isCollected,
      collectStar,
      isUnlocked,
      foundNotice,
      dismissFoundNotice,
      justUnlocked,
      dismissJustUnlocked,
      runPreviewTestReset,
    ]
  );

  return (
    <StarCollectionContext.Provider value={value}>{children}</StarCollectionContext.Provider>
  );
}

export function useStarCollection() {
  const ctx = useContext(StarCollectionContext);
  if (!ctx) {
    throw new Error("useStarCollection은 StarCollectionProvider 내부에서만 사용할 수 있습니다.");
  }
  return ctx;
}
