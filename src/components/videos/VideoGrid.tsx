"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { fetchApprovedVideos } from "@/lib/videos";
import { toErrorMessage } from "@/lib/letters";
import { MONTH_LABELS_EN, MONTH_LABELS_FULL } from "@/lib/videoCategory";
import { useSiteMode } from "@/context/SiteModeContext";
import type { VideoItem } from "@/lib/types";
import VideoCard from "./VideoCard";
import VideoModal from "./VideoModal";
import BestClipsSection from "./BestClipsSection";
import { shouldUseSoopPopup, soopStopPlayback, useSoopPopupPlayer } from "./SoopPopupPlayer";
import StatusToast from "@/components/ui/StatusToast";
import SubmissionGate from "@/components/ui/SubmissionGate";
import ChapterNote from "@/components/narrative/ChapterNote";

type Status = "loading" | "success" | "error";

/** 필름 구멍 한 줄 - 그라데이션 반복으로 그려 요소를 늘리지 않는다. */
const FILM_HOLES =
  "block h-2 bg-[repeating-linear-gradient(90deg,transparent_0_6px,rgba(255,240,215,0.16)_6px_14px,transparent_14px_20px)] bg-[length:20px_4px] bg-center bg-repeat-x";

function FilmFrame({
  active,
  onClick,
  label,
  sub,
  empty = false,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  /** 칸 아래 작은 글씨(ALL의 전체 편수). 월 칸은 아래 월 제목에 번호가 있어 생략한다. */
  sub?: string;
  empty?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex min-w-[52px] shrink-0 flex-col items-center gap-0.5 border px-2.5 py-1.5 transition-colors duration-300 ${
        active
          ? "border-star/60 bg-[linear-gradient(to_bottom,rgba(255,226,170,0.18),rgba(255,226,170,0.05))] text-star"
          : `border-white/10 bg-white/[0.02] hover:border-white/25 hover:text-text ${empty ? "text-text-soft/35" : "text-text-soft"}`
      }`}
    >
      <span className="font-display text-[11px] tracking-[0.15em]">{label}</span>
      {sub && <span className={`font-display text-[9px] tracking-[0.2em] ${active ? "text-star/70" : "text-text-soft/40"}`}>{sub}</span>}
    </button>
  );
}

export default function VideoGrid() {
  const { isContributeMode } = useSiteMode();
  const [status, setStatus] = useState<Status>("loading");
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [errorMessage, setErrorMessage] = useState("");
  /** 현재 열려 있는 Modal이 어느 목록(월 섹션 또는 BEST) 안에서 이전/다음 이동을 해야 하는지 */
  const [modalList, setModalList] = useState<VideoItem[]>([]);
  const [activeVideo, setActiveVideo] = useState<VideoItem | null>(null);
  /** 처음 연 카드 스크린의 위치 - 시네마 스크린이 그 자리에서 커진다(이전/다음 이동 때는 비운다). */
  const [openOrigin, setOpenOrigin] = useState<DOMRect | null>(null);
  /** null이면 ALL */
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  function handleVideoDeleted(id: string) {
    setVideos((prev) => prev.filter((v) => v.id !== id));
    setActiveVideo(null);
    setStatusMessage("영상이 삭제되었습니다.");
  }

  /** 수정 저장 성공 시 해당 영상만 새 값으로 교체한다 - 목록 전체를 다시 불러오지
   * 않고, 지금 열려 있는 상세 Modal의 내용도 바로 최신 값으로 갱신한다. */
  function handleVideoUpdated(updated: VideoItem) {
    setVideos((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
    setModalList((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
    setActiveVideo((prev) => (prev && prev.id === updated.id ? updated : prev));
    setStatusMessage("영상이 수정되었습니다.");
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const data = await fetchApprovedVideos();
        if (cancelled) return;
        setVideos(data);
        setStatus("success");
      } catch (err) {
        if (cancelled) return;
        setErrorMessage(toErrorMessage(err, "영상을 불러오지 못했습니다."));
        setStatus("error");
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // 무대 모드 SOOP은 감상 화면(제목·날짜·순서·좌우 이동)은 그대로 두고, 재생만 공식 플레이어 창 하나에서 한다.
  const soopPopup = useSoopPopupPlayer();
  /** 감상 화면에서 보여줄 영상이 바뀔 때 재생 창도 맞춘다 - SOOP이면 같은 창에서 주소만 바꾸고, 아니면 대기 화면으로. */
  function syncSoopPopup(video: VideoItem | null) {
    if (video && shouldUseSoopPopup(video)) soopPopup.open(video);
    else soopStopPlayback();
  }

  function selectMonth(month: number | null) {
    setSelectedMonth(month);
    setActiveVideo(null);
  }

  function openVideo(list: VideoItem[], video: VideoItem, origin: DOMRect | null = null) {
    syncSoopPopup(video);
    setModalList(list);
    setOpenOrigin(origin);
    setActiveVideo(video);
  }

  const filtered = useMemo(
    () => (selectedMonth === null ? videos : videos.filter((v) => v.month === selectedMonth)),
    [videos, selectedMonth]
  );

  const monthGroups = useMemo(() => {
    const map = new Map<number, VideoItem[]>();
    for (const video of filtered) {
      const list = map.get(video.month) ?? [];
      list.push(video);
      map.set(video.month, list);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([month, items]) => ({ month, items }));
  }, [filtered]);

  /** 영상이 있는 달 - 없는 달의 필름 칸은 흐리게(누를 수는 있다). */
  const monthCounts = useMemo(() => new Set(videos.map((v) => v.month)), [videos]);

  const activeIndex = activeVideo ? modalList.findIndex((v) => v.id === activeVideo.id) : null;

  if (status === "loading") {
    return (
      <div className="flex flex-col items-center gap-4 py-24 text-text-soft">
        <span className="animate-pulse text-2xl text-star">✦</span>
        <p className="text-sm tracking-[0.2em]">영상을 불러오는 중...</p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="mx-auto max-w-md px-6 py-24 text-center">
        <p className="font-serif-kr text-text-soft">영상을 불러오지 못했습니다.</p>
        <p className="mt-2 text-xs text-text-soft/60">{errorMessage}</p>
      </div>
    );
  }

  if (videos.length === 0) {
    return (
      <div className="flex flex-col items-center gap-5 px-6 py-24 text-center">
        <p className="font-serif-kr text-text-soft">
          아직 등록된 영상이 없습니다.
          {!isContributeMode && (
            <>
              <br />
              첫 번째 영상을 보내주세요.
            </>
          )}
        </p>
        {!isContributeMode && (
          <SubmissionGate>
            <Link
              href="/videos/write"
              className="border border-text-soft/40 px-8 py-3 text-sm tracking-[0.2em] text-text transition-colors hover:border-pink hover:text-pink"
            >
              [ 영상 등록하기 ]
            </Link>
          </SubmissionGate>
        )}
      </div>
    );
  }

  return (
    <>
      {/* 추억의 필름 - 위아래 필름 구멍 사이에 달마다 한 칸씩. 고른 달의 칸은 빛이 비친 듯 밝아진다.
          흐림(backdrop-blur) 없이 거의 불투명한 배경만 써서 스크롤 중에도 가볍다. */}
      <nav aria-label="월별 클립 필터 - 추억의 필름" className="sticky top-16 z-30 bg-[#08070b]/95">
        <span aria-hidden className={FILM_HOLES} />
        <div className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 py-1.5 [scrollbar-width:none] sm:justify-center sm:px-6">
          <FilmFrame active={selectedMonth === null} onClick={() => selectMonth(null)} label="ALL" sub={`${videos.length}`} />
          {MONTH_LABELS_EN.map((label, i) => (
            <FilmFrame
              key={label}
              active={selectedMonth === i + 1}
              onClick={() => selectMonth(i + 1)}
              label={label}
              empty={!monthCounts.has(i + 1)}
            />
          ))}
        </div>
        <span aria-hidden className={FILM_HOLES} />
      </nav>

      {monthGroups.length === 0 ? (
        <div className="px-6 py-24 text-center">
          <p className="font-serif-kr text-text-soft">아직 선정된 클립이 없습니다.</p>
        </div>
      ) : (
        <div className="mx-auto max-w-5xl px-6 pb-8">
          {monthGroups.map(({ month, items }) => (
            <section key={month} className="py-10">
              <div className="mb-6 flex items-center gap-3">
                <span className="font-display text-2xl text-text-soft/30 sm:text-3xl">
                  {String(month).padStart(2, "0")}
                </span>
                <span className="font-display text-sm tracking-[0.3em] text-star">
                  {MONTH_LABELS_FULL[month - 1]}
                </span>
                {/* 필름 한 줄 - 이 달의 기억이 몇 편인지 */}
                <span aria-hidden className="h-px flex-1 bg-[linear-gradient(90deg,rgba(255,214,120,0.35),transparent)]" />
                <span className="font-display text-[10px] tracking-[0.3em] text-text-soft/50">
                  {items.length} {items.length === 1 ? "CLIP" : "CLIPS"}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((video, i) => (
                  <VideoCard
                    key={video.id}
                    video={video}
                    delay={(i % 6) * 0.06}
                    onOpen={(origin) => openVideo(items, video, origin)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* modalList로 승인된 전체 목록을 넘긴다 - BestClipsSection이 보여주는
          영상(테스트 모드에서는 실제 best_rank와 무관할 수 있다)이 항상 이
          목록 안에 있어야 이전/다음 탐색이 정상 동작한다. */}
      <BestClipsSection allVideos={videos} onOpen={(video) => openVideo(videos, video)} />

      {/* 일반 메뉴 흐름의 마지막 챕터 - SURPRISE의 존재를 암시하는 문구는 절대
          쓰지 않는다. 다이아 7개를 다 모았는지 여부와 무관하게 항상 같은 조용한
          마무리 문구만 보여준다(ChapterNote가 contribute 모드에서는 스스로 숨는다). */}
      <ChapterNote
        lines={[
          "2026년의 이야기를",
          "끝까지 함께해주셔서 감사합니다.",
          "",
          "이 순간들이 오래도록",
          "좋은 기억으로 남았으면 좋겠습니다. ✦",
        ]}
      />

      <VideoModal
        videos={modalList}
        index={activeIndex}
        origin={openOrigin}
        onClose={() => {
          syncSoopPopup(null);
          setActiveVideo(null);
        }}
        onCloseStart={soopStopPlayback}
        onNavigate={(i) => {
          syncSoopPopup(modalList[i] ?? null);
          setOpenOrigin(null);
          setActiveVideo(modalList[i] ?? null);
        }}
        onDeleted={handleVideoDeleted}
        onUpdated={handleVideoUpdated}
        onStagePopup={soopPopup.open}
        soopState={soopPopup.state?.owner === soopPopup.owner ? soopPopup.state : null}
      />
      <StatusToast message={statusMessage} onDismiss={() => setStatusMessage(null)} />
    </>
  );
}
