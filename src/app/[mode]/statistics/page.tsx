import type { Metadata } from "next";
import Navigation from "@/components/layout/Navigation";
import StatisticsHero from "@/components/statistics/StatisticsHero";
import ByTheNumbersSection from "@/components/statistics/ByTheNumbersSection";
import BroadcastRings from "@/components/statistics/BroadcastRings";
import RecordCard from "@/components/statistics/RecordCard";
import QuoteOfTheYear from "@/components/statistics/QuoteOfTheYear";
import TopList from "@/components/statistics/TopList";
import MonthlyBarChart from "@/components/statistics/MonthlyBarChart";
import BroadcastRecordsSection from "@/components/statistics/BroadcastRecordsSection";
import ChapterNote from "@/components/narrative/ChapterNote";
import NextChapter from "@/components/narrative/NextChapter";
import { STATISTICS_DATA } from "@/data/statistics";
import { DECEMBER_BASIS, RANKING_PERIOD_LABEL, STATS_CUTOFF_LABEL } from "@/data/broadcastStats";

export const metadata: Metadata = {
  title: "Statistics | WONY",
  description: "숫자로 돌아보는 워니의 2026년",
};

function SectionLabel({ children }: { children: string }) {
  return (
    <p className="mb-8 text-center font-display text-xs tracking-[0.4em] text-star">
      {children}
    </p>
  );
}

export default function StatisticsPage() {
  const { records, topContents, topGames, quoteOfTheYear, monthly } = STATISTICS_DATA;

  return (
    <>
      <Navigation />
      <main>
        <StatisticsHero />

        <ByTheNumbersSection />

        <BroadcastRings />

        <ChapterNote lines={["숫자로 남겨놓고 보니", "참 많은 시간을 함께했습니다."]} />

        <section className="mx-auto max-w-4xl px-6 pb-20">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {records.map((record, i) => (
              <RecordCard key={record.title} {...record} delay={i * 0.08} />
            ))}
          </div>
        </section>

        <QuoteOfTheYear {...quoteOfTheYear} />

        <section className="mx-auto max-w-4xl px-6 py-20">
          <SectionLabel>TOP RANKING</SectionLabel>
          <div className="flex flex-col gap-12 sm:flex-row sm:gap-16">
            <div className="flex-1">
              <TopList title="TOP 3 CONTENT" items={topContents} />
            </div>
            <div className="flex-1">
              <TopList title="TOP 3 GAME" items={topGames} delay={0.1} />
            </div>
          </div>
          <p className="mt-10 text-center text-[11px] tracking-[0.05em] text-text-soft/60 sm:text-xs">{RANKING_PERIOD_LABEL} 기준</p>
        </section>

        <section className="mx-auto max-w-4xl px-6 pb-16">
          <SectionLabel>MONTHLY</SectionLabel>
          <MonthlyBarChart data={monthly} />
        </section>

        <BroadcastRecordsSection />

        {/* 집계 기준과 출처 - 숫자가 어디서 왔는지 밝히는 작은 안내 문구. */}
        <p className="mx-auto max-w-2xl break-keep px-6 pb-16 text-center text-[11px] leading-relaxed text-text-soft/60 sm:text-xs">
          {STATS_CUTOFF_LABEL} 시작 방송까지 · 1~11월 방송 기록은 결산표
          {DECEMBER_BASIS === "replay" ? ", 12월은 SOOP 다시보기 기준(결산표와 집계 기준이 달라 실제보다 적을 수 있음)" : ""} · 다시보기 및{" "}
          {RANKING_PERIOD_LABEL.replace("2026년 ", "")} 콘텐츠·게임 순위는{" "}
          <a
            href="https://www.sooplive.com/station/whiteone325/vod/review?page=1"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-text-soft/40 underline-offset-2 transition-colors hover:text-star"
          >
            SOOP 다시보기 목록
          </a>{" "}
          기준
        </p>

        <ChapterNote lines={["하지만 모든 기억을", "숫자로 표현할 수 있는 것은 아니었습니다."]} />

        <NextChapter
          message={["숫자로 남지 않은 이야기들은\n말과 마음으로 남았습니다."]}
          title="남겨진 마음 읽어보기"
          href="/letters"
          transitionPhrase="이번에는 조금 천천히 읽어봅니다."
        />
      </main>
    </>
  );
}
