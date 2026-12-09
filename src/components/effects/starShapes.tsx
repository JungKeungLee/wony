/** 별 7조각 연출에서 함께 쓰는 금빛 별·조각 모양. */

function starPoints(outer: number, inner: number, cx = 50, cy = 50) {
  return Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
}

const STAR_POINTS = starPoints(47, 19);

/** 큰 금빛 별(오각). 크기는 감싸는 요소가 정한다. */
export function GoldStar({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={className}>
      <defs>
        <radialGradient id="gold-star-fill" cx="50%" cy="42%" r="60%">
          <stop offset="0%" stopColor="#fff8dc" />
          <stop offset="45%" stopColor="#ffe08a" />
          <stop offset="100%" stopColor="#e3a83a" />
        </radialGradient>
      </defs>
      <polygon
        points={STAR_POINTS}
        fill="url(#gold-star-fill)"
        stroke="#fff3c4"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 별 조각 - 수집용 다이아와 어울리는 작은 네 갈래 빛. */
export function StarShard({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <path d="M12 0 L14.6 9.4 L24 12 L14.6 14.6 L12 24 L9.4 14.6 L0 12 L9.4 9.4 Z" fill="currentColor" />
    </svg>
  );
}
