"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { motion } from "framer-motion";
import type { ArchiveItem } from "@/data/archive";
import type { ArchiveImage } from "@/lib/types";
import { getArchiveImageUrl } from "@/lib/archiveImages";
import { useInstantMotion } from "@/lib/useInstantMotion";

/** 사진첩에 겹쳐 두는 카드 수 - 그보다 많은 달은 나머지 개수를 "+N"으로 알려준다. */
const MAX_CARDS = 7;
/** 카드 크기 - 모바일은 112x88, sm 이상은 144x112(클래스로 정하고, 펼칠 때 실제 크기를 잰다). */
const CARD_CLASS = "h-[88px] w-28 -ml-14 -mt-11 sm:h-28 sm:w-36 sm:-ml-[72px] sm:-mt-14";
/** 회전 중심 - 카드 아래쪽 바깥(부채의 손잡이 자리). */
const PIVOT_Y = 1.4;
/** 겹쳐 있을 때 카드마다 살짝 다른 기울기 - 손으로 쌓아 둔 사진 더미처럼 보이게. */
const STACK_TILT = [-4, 3, -2, 5, -5, 2, -1];

interface ArchiveMonthAlbumProps {
  monthLabel: string;
  items: ArchiveItem[];
  images: Map<string, ArchiveImage>;
  onOpenPhoto: (archiveId: string) => void;
}

/**
 * 월별 사진첩 - 그 달의 사진(없으면 기록 카드)이 겹쳐 있다가, 누르면 부채처럼 살짝 펼쳐진다.
 * 펼친 상태는 이 컴포넌트가 기억하므로, 사진을 크게 본 뒤 닫아도 펼쳐 둔 모습과
 * 스크롤 위치가 그대로 남는다(사진 보기는 기존 ArchiveImageModal을 그대로 쓴다).
 */
export default function ArchiveMonthAlbum({ monthLabel, items, images, onOpenPhoto }: ArchiveMonthAlbumProps) {
  const instant = useInstantMotion();
  const [open, setOpen] = useState(false);
  const [fan, setFan] = useState({ spread: 0, angle: 0 });
  const boxRef = useRef<HTMLDivElement>(null);

  // 사진이 있는 기록을 앞(위)에 둔다 - 펼치기 전에도 맨 위 카드가 사진이 되도록.
  const withPhoto = items.filter((it) => images.has(it.id));
  const rest = items.filter((it) => !images.has(it.id));
  const cards = [...withPhoto, ...rest].slice(0, MAX_CARDS);
  const hidden = items.length - cards.length;
  if (cards.length === 0) return null;

  const n = cards.length;
  function toggle() {
    if (!open) {
      // 펼칠 폭은 지금 화면에서 사진첩 자리의 실제 너비와 카드 크기에 맞춘다. 카드가 아래쪽 바깥을
      // 중심으로 기울어 옆으로 밀려나는 만큼까지 계산해, 모바일에서도 화면 밖으로 나가지 않게 한다.
      const box = boxRef.current;
      const w = box?.clientWidth ?? 320;
      const card = box?.querySelector<HTMLElement>("[data-album-card]");
      const cw = card?.offsetWidth ?? 112;
      const ch = card?.offsetHeight ?? 88;
      const angle = n > 1 ? (w < 480 ? Math.min(4, 24 / (n - 1)) : Math.min(9, 44 / (n - 1))) : 0;
      const a = (((angle * (n - 1)) / 2) * Math.PI) / 180;
      // 가장 바깥 카드: 회전으로 옆으로 밀리는 거리 + 기울어진 카드의 반폭
      const halfOuter = (PIVOT_Y - 0.5) * ch * Math.sin(a) + (cw / 2) * Math.cos(a) + (ch / 2) * Math.sin(a);
      const spread = n > 1 ? Math.max(0, Math.min(118, (w - 2 * halfOuter - 6) / (n - 1))) : 0;
      setFan({ spread, angle });
    }
    setOpen((v) => !v);
  }

  const transition = instant ? { duration: 0 } : { type: "spring" as const, stiffness: 210, damping: 24 };

  return (
    <div className="mb-8 flex flex-col items-center gap-3">
      {/* 계산이 조금 어긋나도 가로 스크롤이 생기지 않게 좌우만 잘라 둔다(위아래 그림자는 그대로). */}
      <div ref={boxRef} data-archive-album className="relative h-[180px] w-full max-w-[860px] [overflow-x:clip] sm:h-[200px]">
        {cards.map((item, i) => {
          // 펼친 순서는 가운데를 기준으로 좌우 대칭, 맨 위 카드(0)가 가운데에 온다.
          const slot = i === 0 ? 0 : i % 2 === 1 ? -Math.ceil(i / 2) : Math.ceil(i / 2);
          const order = slot + Math.ceil((n - 1) / 2);
          const offset = order - (n - 1) / 2;
          const image = images.get(item.id);
          const fanned = {
            x: offset * fan.spread,
            y: Math.abs(offset) * Math.abs(offset) * 2.2 - 6,
            rotate: offset * fan.angle,
          };
          const stacked = { x: (i % 3) - 1, y: -i * 1.5, rotate: STACK_TILT[i % STACK_TILT.length] };
          const label = `${item.date} ${item.title}`;
          const content = image ? (
            <>
              <Image
                src={getArchiveImageUrl(image.image_path)}
                alt={`${item.title} 대표 이미지`}
                fill
                sizes="144px"
                className="object-cover"
              />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 pb-1.5 pt-5 text-left font-display text-[10px] tracking-[0.08em] text-star">
                {item.date}
              </span>
            </>
          ) : (
            <span className="flex h-full w-full flex-col justify-between bg-[linear-gradient(160deg,#1c1a24,#14131a)] p-3 text-left">
              <span className="font-display text-[10px] tracking-[0.1em] text-star">{item.date}</span>
              <span className="font-serif-kr line-clamp-3 break-keep text-[12px] leading-snug text-text">{item.title}</span>
            </span>
          );

          return (
            <motion.div
              key={item.id}
              data-album-card={image ? "photo" : "record"}
              className={`absolute left-1/2 top-1/2 ${CARD_CLASS}`}
              style={{
                // 펼치면 가운데(맨 위였던) 카드가 가장 앞, 바깥으로 갈수록 뒤로 - 양옆 카드가 가장자리만 살짝 보인다.
                zIndex: open ? 20 - Math.round(Math.abs(offset) * 2) + (offset > 0 ? 1 : 0) : n - i,
                transformOrigin: `50% ${PIVOT_Y * 100}%`,
              }}
              initial={false}
              animate={open ? fanned : stacked}
              transition={instant ? transition : { ...transition, delay: open ? Math.abs(offset) * 0.03 : 0 }}
            >
              {open && image ? (
                <button
                  type="button"
                  onClick={() => onOpenPhoto(item.id)}
                  aria-label={`${label} 사진 크게 보기`}
                  className="relative block h-full w-full overflow-hidden border border-white/20 bg-bg-soft shadow-[0_10px_30px_rgba(0,0,0,0.55)] transition-[border-color,transform] duration-300 hover:-translate-y-1.5 hover:border-star focus-visible:border-star"
                >
                  {content}
                </button>
              ) : (
                <div
                  title={open ? label : undefined}
                  className="relative h-full w-full overflow-hidden border border-white/15 bg-bg-soft shadow-[0_10px_30px_rgba(0,0,0,0.55)]"
                >
                  {content}
                </div>
              )}
            </motion.div>
          );
        })}

        {/* 겹쳐 있을 때는 사진첩 전체가 하나의 버튼 - 누르면 펼쳐진다. */}
        {!open && (
          <button
            type="button"
            onClick={toggle}
            aria-expanded={false}
            aria-label={`${monthLabel} 사진첩 펼치기`}
            className="absolute left-1/2 top-1/2 z-30 h-28 w-[136px] -translate-x-1/2 -translate-y-1/2 cursor-pointer sm:h-[136px] sm:w-[168px]"
          />
        )}
      </div>

      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="text-[11px] tracking-[0.2em] text-text-soft/70 transition-colors hover:text-star"
      >
        {open
          ? "[ 사진첩 접기 ]"
          : `[ 사진첩 펼치기 · ${items.length}개의 기록${withPhoto.length ? ` · 사진 ${withPhoto.length}장` : ""} ]`}
      </button>
      {open && hidden > 0 && <p className="-mt-1 text-[10px] text-text-soft/50">+{hidden}개의 기록은 아래 목록에서 볼 수 있습니다.</p>}
    </div>
  );
}
