"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { isMissingLocalTimelineImage } from "@/lib/timelineImages";

interface TimelineImageProps {
  src: string;
  alt: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
  onClick?: () => void;
}

/**
 * 호출하는 쪽에서 반드시 `key={src}`로 렌더링해야 한다. hasError는 로드 실패를
 * 기억하는 로컬 state라서, src가 나중에 바뀌어도(예: 정적 placeholder 경로 ->
 * Supabase에 등록된 실제 이미지) key가 그대로면 이전 실패 상태를 계속 들고 있어
 * 새 src를 다시 시도하지 않는다. key를 바꿔 컴포넌트를 새로 마운트시켜야
 * hasError가 깨끗하게 초기화된다.
 */
/** 원격 이미지(Storage)가 일시적으로 실패하면 이 간격으로 몇 번만 다시 받는다(최대 2번, 그 뒤 자리표시). */
const RETRY_DELAYS_MS = [1200, 3500];

export default function TimelineImage({
  src,
  alt,
  sizes,
  priority,
  className = "",
  onClick,
}: TimelineImageProps) {
  // 배포에 없는 정적 placeholder 경로면 404 요청 없이 처음부터 자리표시를 보여준다.
  const [hasError, setHasError] = useState(() => isMissingLocalTimelineImage(src));
  /** 지금까지 다시 받은 횟수 - 바뀔 때마다 주소 끝에 표시를 붙여 브라우저가 실패한 응답을 재사용하지 않게 한다. */
  const [retry, setRetry] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const canRetry = /^https?:\/\//.test(src) && retry < RETRY_DELAYS_MS.length;

  useEffect(() => {
    if (!waiting) return;
    const id = window.setTimeout(() => {
      setRetry((n) => n + 1);
      setWaiting(false);
    }, RETRY_DELAYS_MS[retry]);
    return () => window.clearTimeout(id);
  }, [waiting, retry]);

  function handleError() {
    if (canRetry) setWaiting(true);
    else setHasError(true);
  }

  const currentSrc = retry === 0 ? src : `${src}${src.includes("?") ? "&" : "?"}retry=${retry}`;

  return (
    <div
      onClick={onClick}
      className={`relative overflow-hidden bg-bg-soft ${
        onClick ? "cursor-pointer" : ""
      } ${className}`}
    >
      {hasError ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-star/50">
          <span className="text-xl">✦</span>
          <span className="text-[10px] tracking-[0.2em] text-text-soft/50">
            IMAGE SOON
          </span>
        </div>
      ) : waiting ? null : (
        <Image
          key={currentSrc}
          src={currentSrc}
          alt={alt}
          fill
          sizes={sizes}
          priority={priority}
          className="object-cover"
          onError={handleError}
        />
      )}
    </div>
  );
}
