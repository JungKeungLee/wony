import type { CSSProperties } from "react";

interface RevealCharsProps {
  text: string;
  /** 첫 글자가 나타나기 시작하는 시점(ms) */
  delayMs?: number;
  /** 글자 사이 간격(ms) */
  stepMs?: number;
  /** 한 글자가 흐림에서 선명해지는 시간(ms) */
  durationMs?: number;
}

/**
 * 자막을 한 글자씩 흐림에서 선명하게 띄운다(CSS 애니메이션 - 글자마다 JS 애니메이션을 돌리지 않는다).
 * 어절 단위로 묶어 두어 한국어 줄바꿈이 어절 사이에서만 일어나고, "\n"은 줄바꿈으로 바꾼다.
 * 화면 낭독기에는 문장 전체를 한 번에 읽힌다.
 */
export default function RevealChars({ text, delayMs = 0, stepMs = 55, durationMs = 700 }: RevealCharsProps) {
  let index = 0;
  const lines = text.split("\n");
  return (
    <span>
      <span className="sr-only">{text.replace(/\n/g, " ")}</span>
      {lines.map((line, li) => (
        <span key={li} aria-hidden>
          {li > 0 && <br />}
          {line.split(" ").map((word, wi) => (
            <span key={wi}>
              {wi > 0 && " "}
              <span className="inline-block whitespace-nowrap">
                {Array.from(word).map((ch, ci) => {
                  const style = {
                    animationDelay: `${delayMs + index++ * stepMs}ms`,
                    "--caption-dur": `${durationMs}ms`,
                  } as CSSProperties;
                  return (
                    <span key={ci} className="caption-char" style={style}>
                      {ch}
                    </span>
                  );
                })}
              </span>
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}
