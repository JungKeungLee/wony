"use client";

import { useReducedMotion } from "framer-motion";
import { useHasMounted } from "@/lib/useHasMounted";

/**
 * 모션 줄이기 설정이면 true - 애니메이션 없이 결과를 바로 보여줄 때 쓴다.
 * 서버 렌더와 첫 하이드레이션은 항상 false로 맞춘다(모션 줄이기 여부는 브라우저에서만 알 수 있어서,
 * 처음부터 분기하면 마크업이 달라진다). initial은 그대로 두고 animate/transition만 바꾸면 된다.
 */
export function useInstantMotion() {
  const reduced = useReducedMotion() === true;
  const hasMounted = useHasMounted();
  return reduced && hasMounted;
}
