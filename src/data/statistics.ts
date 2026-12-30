import type { StatisticsData } from "@/lib/types";
import { BROADCAST_STATS_2026, formatMonthKo, formatSeconds } from "@/data/broadcastStats";

/**
 * STATISTICS 페이지에 쓰이는 정적 데이터.
 * 기록 카드·TOP 3·월별 차트의 숫자는 전부 src/data/broadcastStats.ts(1~11월 결산표 + 12월 다시보기 기준)에서
 * 가져온다 - 여기서는 화면에 보여줄 문구 형태로만 바꾼다. 숫자를 고치려면 그 파일만 수정하면 된다.
 */
const stats = BROADCAST_STATS_2026;

export const STATISTICS_DATA: StatisticsData = {
  records: [
    {
      title: "가장 긴 방송",
      value: formatSeconds(stats.longestStream.durationSeconds),
      detail: stats.longestStream.dateLabel,
      quote: stats.longestStream.title,
    },
    {
      title: "가장 오래 함께한 달",
      badge: formatMonthKo(stats.mostActiveMonth.month),
      value: formatSeconds(stats.mostActiveMonth.durationSeconds),
      description: `${formatMonthKo(stats.mostActiveMonth.month)} 한 달 동안 가장 오래 함께했어요.`,
    },
    {
      title: "다시보기가 가장 많았던 달",
      badge: formatMonthKo(stats.mostVodsMonth.month),
      value: `${stats.mostVodsMonth.vods}편`,
      description: "가장 많은 다시보기가 남은 달이에요.",
    },
    {
      title: "가장 짧은 방송",
      value: formatSeconds(stats.shortestStream.durationSeconds),
      detail: stats.shortestStream.dateLabel,
      quote: stats.shortestStream.title,
    },
  ],

  topContents: stats.contents.map((c) => ({
    rank: c.rank,
    name: c.name,
    detail: `${c.vods}편 / ${formatSeconds(c.durationSeconds, { omitZeroSeconds: true })}`,
  })),

  topGames: stats.games.map((g) => ({
    rank: g.rank,
    name: g.name,
    detail: `${g.vods}편 / ${formatSeconds(g.durationSeconds, { omitZeroSeconds: true })}`,
  })),

  quoteOfTheYear: {
    quote: "그래도 우리, 끝까지 함께 가보자.",
    date: "2026.09.21",
    description:
      "가장 힘들었던 순간에도 팬들과 함께하겠다는 마음을 전했던 한마디예요.",
  },

  monthly: stats.monthly,
};
