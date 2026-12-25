"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { fetchApprovedVideos } from "@/lib/videos";
import type { VideoItem } from "@/lib/types";
import { AWARDS_DATA, AWARDS_TEST_MODE } from "@/data/awards";
import { useAwardRanksVisible } from "@/lib/useParticipation";
import ChapterNote from "@/components/narrative/ChapterNote";
import AwardsOpening from "./AwardsOpening";
import BestVideoAward from "./BestVideoAward";
import AwardCategoryReveal from "./AwardCategoryReveal";
import AwardsFinale from "./AwardsFinale";

/** 발표 순서. 수상작이 확정(confirmed)된 부문만 화면에 나온다(src/data/awards.ts). */
const CATEGORIES = [
  { key: "bestContent", category: "BEST CONTENT OF THE YEAR", mood: "elegant" },
  { key: "bestGame", category: "BEST GAME OF THE YEAR", mood: "playful" },
  { key: "bestCollab", category: "BEST COLLAB OF THE YEAR", mood: "warm" },
  { key: "legendaryMoment", category: "LEGENDARY MOMENT", mood: "emotional" },
] as const;

/**
 * WONY AWARDS 2026 프로토타입. 다른 페이지와 최대한 얽히지 않도록 이 파일 하나가
 * 전체 순서를 조립한다 - 나중에 이 기능을 쓰지 않기로 하면 src/app/awards,
 * src/components/awards, src/data/awards.ts만 지우면 된다(기존 페이지 코드는
 * 전혀 참조하지 않는다).
 *
 * 순서: 오프닝 -> BEST VIDEO(기존 best_rank 재사용) -> (NEXT AWARD 예고 ->)
 * BEST CONTENT -> BEST GAME -> 감성 문구 -> BEST COLLAB -> LEGENDARY MOMENT ->
 * Grand Finale(+ LETTER로 이어지는 CTA). BEST VIDEO의 1위 발표가 충분히 유지된
 * 뒤, 사용자가 스크롤해서 BEST CONTENT에 들어오면 그 안에서 "NEXT AWARD ->
 * BEST CONTENT OF THE YEAR" 예고가 시작된다(showNextAwardIntro) - BEST VIDEO
 * 쪽에서 화면을 강제로 넘기지 않는다.
 */
export default function AwardsExperience() {
  const [videos, setVideos] = useState<VideoItem[]>([]);
  // 오프닝이 화면을 덮고 있는 동안 BestVideoAward의 발표 타이머가 몰래 진행돼
  // "3위가 안 보이고 2위부터 보인다"는 문제가 있었다 - 오프닝이 완전히 사라진
  // 뒤에야 발표 시퀀스를 시작하도록 이 상태를 넘겨준다.
  const [openingDone, setOpeningDone] = useState(false);
  // 다음 시상(BEST CONTENT 등)은 BEST VIDEO 1위 발표가 끝난 뒤에만 나타난다 - 발표 도중
  // 화면 아래에 다음 상이 미리 보여 긴장감이 풀리던 문제.
  const [videoDone, setVideoDone] = useState(false);
  // 테스트 모드(임의 순위)는 미리보기·관리자에게만 보인다. 일반 방문자는 BEST VIDEO 발표 없이 다음 순서로 넘어간다.
  const ranksVisible = useAwardRanksVisible(AWARDS_TEST_MODE);
  const restVisible = ranksVisible ? videoDone : openingDone;

  useEffect(() => {
    let cancelled = false;
    fetchApprovedVideos()
      .then((data) => {
        if (!cancelled) setVideos(data);
      })
      .catch(() => {
        // 조회 실패해도 페이지 전체가 깨지면 안 된다 - BestVideoAward가 빈 배열을
        // 받으면 각 순위를 "선정 준비 중"으로 대체해 보여준다.
        if (!cancelled) setVideos([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const firstCategory = CATEGORIES.find((c) => AWARDS_DATA[c.key].confirmed)?.key;
  const renderCategory = (c: (typeof CATEGORIES)[number]) => {
    const winner = AWARDS_DATA[c.key];
    if (!winner.confirmed) return null;
    return (
      <AwardCategoryReveal
        key={c.key}
        category={c.category}
        title={winner.title}
        description={winner.description}
        showNextAwardIntro={c.key === firstCategory}
        mood={c.mood}
      />
    );
  };

  return (
    // 배경색을 따로 칠하지 않아 다른 페이지와 같은 별빛(StarField)이 시상식 뒤에도 보인다.
    <main className="relative overflow-x-clip">
      <AwardsOpening onComplete={() => setOpeningDone(true)} />

      {ranksVisible && (
        <BestVideoAward videos={videos} openingDone={openingDone} onCompleted={() => setVideoDone(true)} />
      )}

      {restVisible && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.2, delay: 1.2 }}>
          {/* 수상작이 확정된(confirmed) 부문만 발표한다 - 예시 문구가 방송 화면에 나오지 않게. */}
          {firstCategory && (
            <motion.p
              aria-hidden
              animate={{ opacity: [0.25, 0.7, 0.25], y: [0, 4, 0] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
              className="text-center font-display text-[10px] tracking-[0.4em] text-star/70"
            >
              NEXT AWARD ✦
            </motion.p>
          )}
          {CATEGORIES.slice(0, 2).map((c) => renderCategory(c))}

          <ChapterNote lines={["어떤 순간은 웃음으로,", "어떤 순간은 추억으로 남았습니다."]} />

          {CATEGORIES.slice(2).map((c) => renderCategory(c))}

          <AwardsFinale />
        </motion.div>
      )}
    </main>
  );
}
