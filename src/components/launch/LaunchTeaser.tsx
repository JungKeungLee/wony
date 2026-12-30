"use client";

import { useEffect, useRef, useState } from "react";
import { LAUNCH_OPEN_MS, LAUNCH_STATUS_PATH, type LaunchStatus } from "@/lib/launchSchedule";
import { markLaunchReveal } from "@/lib/introEntry";

/**
 * 정식 공개 예고 화면. 접근 차단은 서버(proxy.ts)가 하고, 이 화면은 보여주기만 한다.
 *
 * - 카운트다운은 /api/launch-status의 서버 시각으로 브라우저 시계 오차를 보정해서 센다.
 * - 1분마다, 그리고 탭이 다시 보일 때 서버 시각을 다시 맞춘다.
 * - 0초가 되면 0~2초 무작위로 기다린 뒤 3초마다 서버 공개 상태를 묻고, 서버가 public이라고
 *   답하면 메인 화면으로 이동한다(서버가 공개하기 전에는 절대 이동하지 않는다).
 * - 정각 연출(화면만 - 공개 여부는 위의 서버 응답으로만 정한다): 마지막 10초는 제목·안내·로고·카운트다운 칸이 걷히고
 *   별빛 배경만 남은 채 화면 가운데 큰 금빛 숫자가 10부터 1까지 바뀐다(마지막 3초는 숫자와 별빛이 조금씩 밝아짐).
 *   0초가 되면 숫자가 사라지고 가운데 별이 밝아지며 금빛 별가루와 빛의 물결이 퍼진 뒤 화면이 검게 잦아든다(약 3초).
 *   메인으로는 연출이 끝나고 서버가 공개를 확인했을 때 넘어간다 - 서버 확인이 늦으면 검은 화면에서 기다린다.
 *   메인은 이 탭에 남긴 표시(markLaunchReveal)를 보고 별빛 전환을 다시 하지 않고 바로 인트로 영상을 시작한다.
 * - 움직임은 CSS opacity/transform만 쓰고, 모션 줄이기 설정이면 멈춘다(정각에는 화면만 조용히 어두워진다).
 */

const RESYNC_MS = 60_000;
const OPEN_POLL_MS = 3_000;
const OPEN_JITTER_MS = 2_000;
/** 0초 연출 길이 - 별 발광·별가루·빛의 물결 뒤 화면이 완전히 검어질 때까지(globals.css .teaser-reveal-* 와 맞춘다). */
const REVEAL_MS = 2_900;
/** 마지막 몇 초를 화면 가운데 큰 숫자로 셀지(그동안 다른 글씨는 모두 걷힌다). */
const FINAL_COUNT = 10;
/** 그중 마지막 몇 초는 숫자와 별빛을 조금씩 더 밝힌다. */
const FINAL_HOT = 3;
/** 연출이 시작되면 미리 연결해 두는 곳(인트로 영상 플레이어) - 영상 ID는 공개 후 메인에서만 받는다. */
const PRECONNECT_ORIGINS = ["https://www.youtube-nocookie.com", "https://www.youtube.com", "https://i.ytimg.com"];

/** 빌드와 브라우저에서 같은 위치가 나오도록 고정 시드로 만든 배경 별. */
const BACKGROUND_STARS = (() => {
  let seed = 20261231;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({ length: 46 }, () => ({
    left: rand() * 100,
    top: rand() * 100,
    size: rand() < 0.18 ? 2.5 : rand() < 0.5 ? 1.6 : 1.1,
    delay: rand() * 6,
    duration: 3.5 + rand() * 4,
  }));
})();

function splitRemaining(totalSeconds: number) {
  const total = Math.max(0, totalSeconds);
  return {
    days: Math.floor(total / 86_400),
    hours: Math.floor((total % 86_400) / 3_600),
    minutes: Math.floor((total % 3_600) / 60),
    seconds: total % 60,
  };
}

/** 별가루 - 가운데 별에서 사방으로 퍼진다(고정 시드라 빌드와 브라우저에서 같은 값). */
const REVEAL_DUST = (() => {
  let seed = 20261230;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({ length: 18 }, (_, i) => {
    const angle = (i / 18) * Math.PI * 2 + rand() * 0.35;
    const distance = 90 + rand() * 150;
    return {
      dx: Math.cos(angle) * distance,
      dy: Math.sin(angle) * distance,
      size: rand() < 0.3 ? 3 : 2,
      delay: rand() * 0.35,
      duration: 1.5 + rand() * 0.7,
    };
  });
})();

function preconnectIntroPlayer() {
  for (const href of PRECONNECT_ORIGINS) {
    if (document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) continue;
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = href;
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);
  }
}

export default function LaunchTeaser() {
  /** 서버 시각 - 브라우저 시각(ms). 서버 응답 전에는 0(브라우저 시각 그대로). */
  const offsetRef = useRef(0);
  /** 공개까지 남은 초(올림). 초가 바뀔 때만 다시 그린다. */
  const [remaining, setRemaining] = useState<number | null>(null);
  /** 0초 연출을 시작했는지(한 번만). */
  const [revealing, setRevealing] = useState(false);

  useEffect(() => {
    let disposed = false;
    let openPollTimer: number | undefined;
    let revealTimer: number | undefined;
    let openPolling = false;
    let revealStarted = false;
    let revealDone = false;
    let serverOpen = false;
    let leaving = false;

    function goToMain() {
      if (leaving) return;
      leaving = true;
      if (revealStarted) markLaunchReveal();
      window.location.replace("/");
    }

    function startReveal() {
      if (revealStarted) return;
      revealStarted = true;
      setRevealing(true);
      preconnectIntroPlayer();
      revealTimer = window.setTimeout(() => {
        revealDone = true;
        if (serverOpen) goToMain();
      }, REVEAL_MS);
    }

    const remainingMs = () => LAUNCH_OPEN_MS - (Date.now() + offsetRef.current);
    const tick = () => setRemaining(Math.max(0, Math.ceil(remainingMs() / 1000)));

    async function checkStatus(): Promise<boolean> {
      try {
        const sentAt = Date.now();
        const res = await fetch(LAUNCH_STATUS_PATH, { cache: "no-store" });
        if (!res.ok) return false;
        const status = (await res.json()) as LaunchStatus;
        const receivedAt = Date.now();
        if (disposed) return false;
        offsetRef.current = status.now + (receivedAt - sentAt) / 2 - receivedAt;
        tick();
        if (status.phase !== "locked") {
          serverOpen = true;
          // 정각 연출 중이면 연출을 끝까지 보여준 뒤 넘어간다(그 전에 이미 공개됐던 화면은 바로 이동).
          if (!revealStarted || revealDone) goToMain();
          return true;
        }
      } catch {
        // 네트워크 오류는 다음 확인 때 다시 시도한다.
      }
      return false;
    }

    function startOpenPolling() {
      if (openPolling) return;
      openPolling = true;
      const poll = async () => {
        if (disposed) return;
        if (await checkStatus()) return;
        openPollTimer = window.setTimeout(poll, OPEN_POLL_MS);
      };
      openPollTimer = window.setTimeout(poll, Math.random() * OPEN_JITTER_MS);
    }

    tick();
    void checkStatus();

    // 0.25초마다 확인하지만 남은 초가 바뀔 때만 다시 그려진다(같은 값이면 React가 건너뜀).
    const secondTimer = window.setInterval(() => {
      tick();
      if (remainingMs() <= 0) {
        startReveal();
        startOpenPolling();
      }
    }, 250);
    // 숨겨진 탭(다른 탭·최소화)에서는 다시 확인하지 않는다 - 돌아오면 아래 visibilitychange에서 곧바로 확인한다.
    const resyncTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") void checkStatus();
    }, RESYNC_MS);

    const onVisible = () => {
      if (document.visibilityState === "visible") void checkStatus();
    };
    // 뒤로 가기 캐시(bfcache)로 돌아온 경우에도 공개 여부를 다시 확인한다.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) void checkStatus();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);

    return () => {
      disposed = true;
      window.clearInterval(secondTimer);
      window.clearInterval(resyncTimer);
      if (openPollTimer) window.clearTimeout(openPollTimer);
      if (revealTimer) window.clearTimeout(revealTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  const parts = remaining === null ? null : splitRemaining(remaining);
  // 마지막 10초: 가운데 큰 숫자만(다른 글씨는 걷힘). 마지막 3초는 조금 더 밝게.
  const finalCount = !revealing && remaining !== null && remaining > 0 && remaining <= FINAL_COUNT ? remaining : null;
  const hot = finalCount !== null && finalCount <= FINAL_HOT;
  const cells: { label: string; value: number | undefined }[] = [
    { label: "일", value: parts?.days },
    { label: "시간", value: parts?.hours },
    { label: "분", value: parts?.minutes },
    { label: "초", value: parts?.seconds },
  ];

  return (
    <main
      className={`teaser-root ${finalCount !== null || revealing ? "teaser-final" : ""} ${hot ? "teaser-final-hot" : ""} ${revealing ? "teaser-revealing" : ""} relative flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden px-6 py-14 text-center`}
    >
      {/* 밤하늘: 위쪽 깊은 네이비, 중앙 별 뒤로 은은한 금빛 조명, 가장자리 비네팅 */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 70% 55% at 50% 38%, rgba(255,214,140,0.10), transparent 70%)," +
            "radial-gradient(ellipse 120% 90% at 50% 0%, #0d1430 0%, #080b16 55%, #04050b 100%)",
        }}
      />
      <div aria-hidden className="teaser-spotlight pointer-events-none absolute inset-x-0 top-0 mx-auto h-[70vh] max-w-3xl" />
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {BACKGROUND_STARS.map((s, i) => (
          <span
            key={i}
            className="teaser-twinkle absolute rounded-full bg-[#fff4d6]"
            style={{
              left: `${s.left}%`,
              top: `${s.top}%`,
              width: s.size,
              height: s.size,
              animationDelay: `${s.delay}s`,
              animationDuration: `${s.duration}s`,
            }}
          />
        ))}
      </div>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(ellipse 85% 75% at 50% 50%, transparent 55%, rgba(0,0,0,0.55) 100%)" }}
      />

      <div className="teaser-rise relative z-10 flex w-full max-w-2xl flex-col items-center">
        <p className="font-display text-[11px] tracking-[0.42em] text-star/80 sm:text-sm">
          2026 WONY YEAR END PROJECT
        </p>

        {/* 네 꼭짓점 금빛 별 */}
        <div className="relative my-8 flex h-24 w-24 items-center justify-center sm:my-10 sm:h-32 sm:w-32">
          <span aria-hidden className="teaser-star-glow absolute inset-[-60%] rounded-full" />
          <svg viewBox="0 0 100 100" className="teaser-star relative h-full w-full" aria-hidden>
            <defs>
              <linearGradient id="teaser-gold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fff6dc" />
                <stop offset="45%" stopColor="#ffe6a7" />
                <stop offset="100%" stopColor="#c9a35c" />
              </linearGradient>
            </defs>
            <path
              d="M50 2 C53 34 66 47 98 50 C66 53 53 66 50 98 C47 66 34 53 2 50 C34 47 47 34 50 2 Z"
              fill="url(#teaser-gold)"
            />
          </svg>
        </div>

        <h1 className="font-serif-kr text-[28px] font-bold leading-snug text-text [text-shadow:0_2px_18px_rgba(255,214,140,0.18)] sm:text-5xl">
          우리가 함께 빛났던 순간들
        </h1>
        <p className="mt-5 font-serif-kr text-[15px] leading-[1.9] text-text-soft sm:mt-6 sm:text-lg">
          워니와 워냥이들이 함께한
          <br />
          2026년의 소중한 기억
        </p>

        <div aria-hidden className="my-8 h-px w-40 bg-gradient-to-r from-transparent via-star/60 to-transparent sm:my-10 sm:w-56" />

        <p className="font-display text-3xl tracking-[0.12em] text-star sm:text-5xl">2026.12.30</p>
        <p className="mt-2 font-display text-sm tracking-[0.4em] text-star/75 sm:text-lg">PM 07:30</p>

        <p className="mt-9 text-[11px] tracking-[0.3em] text-text-soft/80 sm:mt-11 sm:text-xs">공개까지 남은 시간</p>
        <div
          className="mt-4 grid w-full max-w-md grid-cols-4 gap-2 sm:gap-4"
          role="timer"
          aria-live="off"
          aria-label={
            parts ? `공개까지 ${parts.days}일 ${parts.hours}시간 ${parts.minutes}분 ${parts.seconds}초` : "공개까지 남은 시간"
          }
        >
          {cells.map((c) => (
            <div
              key={c.label}
              className="flex flex-col items-center rounded-sm border border-star/20 bg-white/[0.025] py-3 shadow-[inset_0_0_18px_rgba(255,214,140,0.05)] sm:py-4"
            >
              <span className="font-display text-[26px] leading-none lining-nums tabular-nums text-text sm:text-4xl">
                {c.value === undefined ? "--" : String(c.value).padStart(2, "0")}
              </span>
              <span className="mt-2 text-[10px] tracking-[0.2em] text-text-soft/80 sm:text-xs">{c.label}</span>
            </div>
          ))}
        </div>

        <p className="mt-9 font-serif-kr text-[15px] text-text/90 sm:mt-11 sm:text-lg">우리의 이야기가 곧 공개됩니다.</p>

        <p className="mt-12 font-display text-[10px] tracking-[0.38em] text-star/60 sm:mt-14 sm:text-xs">
          WITH LOVE, FROM WONYANGI
        </p>
      </div>

      {/* 정각 연출 마지막 - 화면이 검게 잦아들고, 메인의 인트로 영상(검은 화면에서 시작)으로 이어진다. */}
      {/* 마지막 10초 숫자와 0초의 가운데 별 - 화면 정중앙(위 글씨들은 이때 모두 걷혀 있다). */}
      {(finalCount !== null || revealing) && (
        <div aria-hidden className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
          {finalCount !== null && (
            <span key={finalCount} className="teaser-big-count font-display lining-nums tabular-nums">
              {finalCount}
            </span>
          )}
          {revealing && (
            <span className="teaser-center relative block h-24 w-24 sm:h-28 sm:w-28">
              <span className="teaser-center-glow absolute inset-[-150%] rounded-full" />
              <svg viewBox="0 0 100 100" className="teaser-center-star absolute inset-0 h-full w-full">
                <defs>
                  <linearGradient id="teaser-gold-center" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#fff6dc" />
                    <stop offset="45%" stopColor="#ffe6a7" />
                    <stop offset="100%" stopColor="#c9a35c" />
                  </linearGradient>
                </defs>
                <path
                  d="M50 2 C53 34 66 47 98 50 C66 53 53 66 50 98 C47 66 34 53 2 50 C34 47 47 34 50 2 Z"
                  fill="url(#teaser-gold-center)"
                />
              </svg>
              <span className="teaser-reveal-wave" />
              <span className="teaser-reveal-wave teaser-reveal-wave-late" />
              {REVEAL_DUST.map((d, i) => (
                <span
                  key={i}
                  className="teaser-reveal-dust"
                  style={
                    {
                      width: d.size,
                      height: d.size,
                      "--dx": `${d.dx.toFixed(1)}px`,
                      "--dy": `${d.dy.toFixed(1)}px`,
                      animationDelay: `${(0.15 + d.delay).toFixed(2)}s`,
                      animationDuration: `${d.duration.toFixed(2)}s`,
                    } as React.CSSProperties
                  }
                />
              ))}
            </span>
          )}
        </div>
      )}

      {/* 정각 연출 마지막 - 화면이 검게 잦아들고, 메인의 인트로 영상(검은 화면에서 시작)으로 이어진다. */}
      {revealing && <div aria-hidden className="teaser-reveal-veil pointer-events-none fixed inset-0 z-20 bg-black" />}
    </main>
  );
}
