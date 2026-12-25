"use client";

import type { ReactNode } from "react";
import { useSubmissionsOpen } from "@/lib/useParticipation";

/** 등록 마감 뒤(정식 공개 이후 감상 전용 포함)에는 감싼 등록 버튼을 그리지 않는다. lib/useParticipation.ts 참고. */
export default function SubmissionGate({ children }: { children: ReactNode }) {
  return useSubmissionsOpen() ? <>{children}</> : null;
}
