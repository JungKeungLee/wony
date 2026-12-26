"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { fetchApprovedFanArt, getFanArtThumb } from "@/lib/fanArt";
import { toErrorMessage } from "@/lib/letters";
import type { FanArt } from "@/lib/types";
import FanArtCard from "./FanArtCard";
import FanArtModal from "./FanArtModal";
import FanArtStarMosaic from "./FanArtStarMosaic";
import FanArtRingGallery from "./FanArtRingGallery";
import FanArtStarPortal from "./FanArtStarPortal";
import { useSiteMode } from "@/context/SiteModeContext";
import { FANART_STAR_OPEN_EVENT } from "./FanArtStarButton";
import StatusToast from "@/components/ui/StatusToast";
import SubmissionGate from "@/components/ui/SubmissionGate";

/**
 * 첫 화면 팬아트 로딩 우선순위. 그리드는 모바일 2열 / sm 3열 / lg 4열이라
 * - 앞 2개: 어느 화면 폭에서도 첫 줄이므로 즉시(eager) + 높은 우선순위로 받는다.
 * - 3~4번째: 화면 폭에 따라 첫 화면일 수도 아닐 수도 있어 lazy는 유지하고 우선순위만 높인다
 *   (화면에 보이지 않으면 내려받지 않는다).
 * - 나머지: 기존과 같은 lazy.
 */
const EAGER_FAN_ART_COUNT = 2;
const HIGH_PRIORITY_FAN_ART_COUNT = 4;

type Status = "loading" | "success" | "error";

/** 전시 열 수 - 모바일 2열 / sm 3열 / lg 4열(기존 그리드와 같은 기준). */
function columnsForWidth(width: number) {
  return width >= 1024 ? 4 : width >= 640 ? 3 : 2;
}

function useColumnCount() {
  const [count, setCount] = useState(2);
  useEffect(() => {
    const update = () => setCount(columnsForWidth(window.innerWidth));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return count;
}

/** 명패 높이를 그림 폭 대비 대략 이만큼으로 보고 열 높이를 계산한다. */
const CAPTION_RATIO = 0.32;

/**
 * 원본 비율을 지키는 벽돌형 배치 - 작품을 목록 순서대로, 지금까지 가장 짧은 열에 하나씩 건다.
 * 가로형·세로형·정사각형이 섞여도 열 높이가 고르게 맞고, 읽는 순서(최신순)도 위에서 아래로 유지된다.
 * 크기를 모르는 작품(썸네일 생성 전 새 작품)은 정사각형으로 보고 자리를 잡는다.
 */
function distribute(arts: FanArt[], columns: number) {
  const cols: { art: FanArt; index: number }[][] = Array.from({ length: columns }, () => []);
  const heights = new Array<number>(columns).fill(0);
  arts.forEach((art, index) => {
    const thumb = getFanArtThumb(art.id);
    const ratio = thumb ? thumb.height / thumb.width : 1;
    let target = 0;
    for (let c = 1; c < columns; c++) if (heights[c] < heights[target] - 0.01) target = c;
    cols[target].push({ art, index });
    heights[target] += ratio + CAPTION_RATIO;
  });
  return cols;
}

export default function FanArtGallery() {
  const [status, setStatus] = useState<Status>("loading");
  const [arts, setArts] = useState<FanArt[]>([]);
  const [errorMessage, setErrorMessage] = useState("");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [openOrigin, setOpenOrigin] = useState<DOMRect | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [mosaicOpen, setMosaicOpen] = useState(false);
  // 정식 공개·미리보기 화면은 목록 대신 "별빛 전시관"(둥근 3D 전시)으로 감상한다. 등록 기간 화면은 기존 목록 그대로.
  const { isPublicMode } = useSiteMode();
  const [ringOpen, setRingOpen] = useState(false);
  const [ringIndex, setRingIndex] = useState(0);
  const [ringIntroPlayed, setRingIntroPlayed] = useState(false);
  /** 전시관 입구(가운데 별) - "모두의 별 보기"는 위·아래 버튼 모두 이 별부터 띄우고, 별을 눌러야 전시관이 열린다. */
  const [doorOpen, setDoorOpen] = useState(false);
  const closeDoor = useCallback(() => setDoorOpen(false), []);
  const enterRing = useCallback(() => {
    // 별빛이 화면을 덮은 순간 전시관을 뒤에 연다 - 들어올 때마다 작품이 하나씩 떠오르는 등장을 다시 보여준다
    setActiveIndex(null);
    setRingIntroPlayed(false);
    setRingOpen(true);
  }, []);
  const closeRing = useCallback(() => {
    setRingOpen(false);
    setRingIntroPlayed(true);
  }, []);
  const selectFromRing = useCallback((i: number, origin: DOMRect) => {
    // 전시관은 열어 둔 채(감상 중에는 숨김) 개별 감상으로 넘어가고, 감상을 닫으면 그 작품 앞으로 돌아온다
    setRingIntroPlayed(true);
    setRingIndex(i);
    setOpenOrigin(origin);
    setActiveIndex(i);
  }, []);
  const closeMosaic = useCallback(() => setMosaicOpen(false), []);
  /** 상단 버튼을 목록이 다 오기 전에 눌렀으면, 도착하는 대로 연다. */
  const [mosaicRequested, setMosaicRequested] = useState(false);
  useEffect(() => {
    const onOpen = () => setMosaicRequested(true);
    window.addEventListener(FANART_STAR_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(FANART_STAR_OPEN_EVENT, onOpen);
  }, []);
  if (mosaicRequested && status === "success" && arts.length > 0) {
    setMosaicRequested(false);
    setActiveIndex(null);
    if (isPublicMode) setDoorOpen(true);
    else setMosaicOpen(true);
  }
  const columnCount = useColumnCount();
  const columns = useMemo(() => distribute(arts, columnCount), [arts, columnCount]);
  // 성능: 감상 화면을 열거나 이전·다음으로 넘길 때마다(선택 번호만 바뀌어도) 작품 카드 수십 개가 다시 그려지지 않게
  // 목록은 배치가 바뀔 때만 새로 만든다. 카드가 쓰는 함수는 상태 setter뿐이라 항상 같다.
  const grid = useMemo(
    () => (
      // 작품 위 조명(카드 밖 20px까지 번짐)이 휴대폰에서 화면 옆으로 4px 삐져나가 가로로 흔들리지 않게 좌우만 자른다(가장자리는 거의 투명).
      <div className="mx-auto flex max-w-6xl items-start gap-4 px-4 pb-16 pt-4 sm:gap-7 sm:px-6 lg:gap-9 [overflow-x:clip]">
        {columns.map((column, c) => (
          <div key={c} className="flex min-w-0 flex-1 flex-col gap-8 sm:gap-11">
            {column.map(({ art, index: i }) => (
              <FanArtCard
                key={art.id}
                art={art}
                number={i + 1}
                delay={c * 0.08}
                loadPriority={i < EAGER_FAN_ART_COUNT ? "eager" : i < HIGH_PRIORITY_FAN_ART_COUNT ? "high" : "lazy"}
                onOpen={(origin) => {
                  setOpenOrigin(origin);
                  setActiveIndex(i);
                }}
              />
            ))}
          </div>
        ))}
      </div>
    ),
    [columns]
  );

  function handleFanArtDeleted(id: string) {
    setArts((prev) => prev.filter((a) => a.id !== id));
    setActiveIndex(null);
    setStatusMessage("팬아트가 삭제되었습니다.");
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const data = await fetchApprovedFanArt();
        if (cancelled) return;
        setArts(data);
        setStatus("success");
      } catch (err) {
        if (cancelled) return;
        setErrorMessage(toErrorMessage(err, "팬아트를 불러오지 못했습니다."));
        setStatus("error");
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (status === "loading") {
    return (
      <div className="flex flex-col items-center gap-4 py-24 text-text-soft">
        <span className="animate-pulse text-2xl text-star">✦</span>
        <p className="text-sm tracking-[0.2em]">팬아트를 불러오는 중...</p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="mx-auto max-w-md px-6 py-24 text-center">
        <p className="font-serif-kr text-text-soft">팬아트를 불러오지 못했습니다.</p>
        <p className="mt-2 text-xs text-text-soft/60">{errorMessage}</p>
      </div>
    );
  }

  if (arts.length === 0) {
    return (
      <div className="flex flex-col items-center gap-5 px-6 py-24 text-center">
        <p className="font-serif-kr text-text-soft">
          아직 전시된 팬아트가 없습니다.
          <br />
          첫 번째 작품을 보내주세요.
        </p>
        <SubmissionGate>
          <Link
            href="/fan-art/write"
            className="border border-text-soft/40 px-8 py-3 text-sm tracking-[0.2em] text-text transition-colors hover:border-pink hover:text-pink"
          >
            [ 팬아트 보내기 ]
          </Link>
        </SubmissionGate>
      </div>
    );
  }

  if (isPublicMode) {
    return (
      <>
        <section className="relative flex flex-col items-center gap-7 overflow-hidden px-6 pb-36 pt-14 text-center sm:pt-20">
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[720px] max-w-[140vw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(255,214,140,0.12),transparent_68%)]"
          />
          <span className="relative font-display text-[11px] tracking-[0.5em] text-star/75">STARLIGHT GALLERY</span>
          <p className="relative break-keep font-serif-kr text-base leading-relaxed text-text-soft sm:text-lg">
            {arts.length}점의 마음이 별빛 전시관에 걸려 있습니다.
            <br />
            불을 켜고, 한 점씩 천천히 둘러보세요.
          </p>
          <button
            type="button"
            onClick={() => setDoorOpen(true)}
            className="group relative mt-2 inline-flex items-center gap-3 border border-star/50 px-10 py-4 text-base tracking-[0.25em] text-star shadow-[0_0_40px_-12px_rgba(255,214,140,0.6)] transition-colors hover:border-star hover:bg-star/10 sm:px-14 sm:py-5 sm:text-lg"
          >
            <span aria-hidden className="inline-block transition-transform duration-700 group-hover:rotate-[72deg]">
              ✦
            </span>
            모두의 별 보기
          </button>
        </section>

        <FanArtStarPortal open={doorOpen} lockScroll={!ringOpen} onCancel={closeDoor} onEnter={enterRing} onDone={closeDoor} />

        <FanArtRingGallery
          arts={arts}
          open={ringOpen && activeIndex === null}
          startIndex={ringIndex}
          playIntro={!ringIntroPlayed}
          onClose={closeRing}
          onSelect={selectFromRing}
        />

        <FanArtModal
          arts={arts}
          index={activeIndex}
          origin={openOrigin}
          onClose={() => {
            if (activeIndex !== null) setRingIndex(activeIndex);
            setActiveIndex(null);
          }}
          onNavigate={(i) => {
            setOpenOrigin(null);
            setActiveIndex(i);
          }}
          onDeleted={handleFanArtDeleted}
        />
        <StatusToast message={statusMessage} onDismiss={() => setStatusMessage(null)} />
      </>
    );
  }

  return (
    <>
      {grid}

      {/* 전시의 마지막. "모두의 별 보기"는 메뉴 상단(FanArtHero)으로 옮겼다. */}
      <div className="flex flex-col items-center gap-3 px-6 pb-32 text-center">
        <span aria-hidden className="text-star/60">✦</span>
        <p className="break-keep font-serif-kr text-sm text-text-soft sm:text-base">
          여기까지 {arts.length}점의 작품을 함께 보셨습니다
        </p>
      </div>

      <FanArtStarMosaic
        arts={arts}
        open={mosaicOpen}
        onClose={closeMosaic}
        onSelect={(i, origin) => {
          setMosaicOpen(false);
          setOpenOrigin(origin);
          setActiveIndex(i);
        }}
      />

      <FanArtModal
        arts={arts}
        index={activeIndex}
        origin={openOrigin}
        onClose={() => setActiveIndex(null)}
        onNavigate={(i) => {
          // 이전/다음 작품은 카드에서 커지는 연출 없이 바로 바꾼다.
          setOpenOrigin(null);
          setActiveIndex(i);
        }}
        onDeleted={handleFanArtDeleted}
      />
      <StatusToast message={statusMessage} onDismiss={() => setStatusMessage(null)} />
    </>
  );
}
