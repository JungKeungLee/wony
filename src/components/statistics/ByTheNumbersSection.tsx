"use client";

import StatCard from "./StatCard";
import { BROADCAST_STATS_2026, formatSeconds } from "@/data/broadcastStats";
import type { HighlightStat } from "@/lib/types";

/**
 * BY THE NUMBERS 카드 4개 - 실제 2026년 집계 데이터(BROADCAST_STATS_2026)에서
 * 직접 계산한다. 숫자를 여기 두 번 적지 않도록, 원본 값은 전부
 * src/data/broadcastStats.ts 한 곳에서만 관리한다.
 *
 * "use client" 컴포넌트로 따로 뺀 이유: format 함수를 Server Component인
 * page.tsx에서 직접 만들어 StatCard(Client Component)에 prop으로 넘기면
 * "함수는 Client Component에 직접 전달할 수 없다"는 RSC 직렬화 오류가 난다.
 */
const BY_THE_NUMBERS: HighlightStat[] = [
  {
    value: BROADCAST_STATS_2026.vodCount,
    label: "VODS",
    description: "2026년 방송 다시보기",
    format: (v) => `${Math.round(v).toLocaleString("en-US")}편`,
  },
  {
    // 294는 방송일 수가 아니라 방송 횟수다(하루에 두 번 켠 날도 있음).
    value: BROADCAST_STATS_2026.broadcastCount,
    label: "ON AIR",
    description: "워니가 방송을 켠 횟수",
    format: (v) => `${Math.round(v).toLocaleString("en-US")}회`,
  },
  {
    // 초 단위로 카운트업해서 "3,341시간 55분 33초"까지 그대로 보여준다.
    value: BROADCAST_STATS_2026.totalSeconds,
    label: "TOGETHER",
    description: "함께한 총 방송시간",
    format: (v) => formatSeconds(v),
    // 좁은 2단(모바일) 카드에서는 "3,341시간 / 55분 33초"처럼 어절 단위로 줄바꿈된다.
    allowWrap: true,
  },
  {
    value: BROADCAST_STATS_2026.averageSeconds,
    label: "AVERAGE",
    description: "방송 한 번에 평균",
    format: (v) => formatSeconds(v),
    allowWrap: true,
  },
];

export default function ByTheNumbersSection() {
  return (
    <section className="mx-auto max-w-4xl px-6 pb-16">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {BY_THE_NUMBERS.map((highlight, i) => (
          <StatCard key={highlight.label} {...highlight} delay={i * 0.1} />
        ))}
      </div>
    </section>
  );
}
