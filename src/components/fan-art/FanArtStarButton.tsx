"use client";

/** 상단(히어로)의 "모두의 별 보기" 버튼이 갤러리에 보내는 신호. 히어로는 서버 컴포넌트라 상태를 직접 나눌 수 없다. */
export const FANART_STAR_OPEN_EVENT = "wony:fanart-star-open";

export default function FanArtStarButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(FANART_STAR_OPEN_EVENT))}
      className="group inline-flex items-center gap-2 border border-star/40 px-7 py-3 text-sm tracking-[0.2em] text-star transition-colors hover:border-star hover:bg-star/10"
    >
      <span aria-hidden className="inline-block transition-transform duration-500 group-hover:rotate-[72deg]">
        ✦
      </span>
      모두의 별 보기
    </button>
  );
}
