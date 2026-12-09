"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import Image from "next/image";
import type { ArchiveItem } from "@/data/archive";
import { getArchiveImageUrl } from "@/lib/archiveImages";
import type { ArchiveComment, ArchiveImage } from "@/lib/types";
import { useBodyScrollLock, useEscapeKey } from "@/lib/useModalBehavior";

function pickRandomIndex(length: number, excludeIndex: number | null): number {
  if (length <= 1) return 0;
  let next = Math.floor(Math.random() * length);
  while (next === excludeIndex) {
    next = Math.floor(Math.random() * length);
  }
  return next;
}

/**
 * ARCHIVE 아래의 작은 "기억 상자" - 기록 하나를 무작위로 열어본다. 기록·대표 이미지·MEMORY NOTE는
 * ARCHIVE 화면(ArchiveContent)이 이미 불러온 것을 그대로 받아 쓴다 - 같은 화면에서 archive_entries를
 * 다시 조회하거나, 열 때마다 이미지·메모를 하나씩 다시 조회하지 않는다. ARCHIVE에서 기록을
 * 추가/수정/삭제하면 같은 상태를 보므로 여기에도 바로 반영된다.
 */
export default function RandomMemoryTeaser({
  memories,
  images,
  comments,
}: {
  memories: ArchiveItem[];
  images: Map<string, ArchiveImage>;
  comments: Map<string, ArchiveComment>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [index, setIndex] = useState<number | null>(null);

  function openMemory(nextIndex: number) {
    setIndex(nextIndex);
    setIsOpen(true);
  }

  function handleOpenRandom() {
    if (memories.length === 0) return;
    openMemory(pickRandomIndex(memories.length, index));
  }

  function closeModal() {
    setIsOpen(false);
  }

  useBodyScrollLock(isOpen);
  useEscapeKey(isOpen, closeModal);

  const item = index !== null ? memories[index] : null;
  const image = item ? images.get(item.id) ?? null : null;
  const comment = item ? comments.get(item.id) ?? null : null;

  return (
    <section className="mx-auto max-w-5xl break-keep [overflow-wrap:anywhere] px-6 pb-20 text-center">
      <button
        type="button"
        onClick={handleOpenRandom}
        disabled={memories.length === 0}
        className="group mx-auto flex flex-col items-center gap-2 border border-white/10 bg-bg-soft/40 px-10 py-7 transition-colors hover:border-star/40 hover:bg-bg-soft/70 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <span
          aria-hidden
          className="text-lg text-star transition-transform duration-500 group-hover:scale-110 group-hover:drop-shadow-[0_0_6px_rgba(255,230,167,0.6)]"
        >
          ✦
        </span>
        <span className="font-display text-sm tracking-[0.25em] text-text">
          오늘의 추억 열기
        </span>
        <span className="font-serif-kr text-xs text-text-soft">
          2026년의 기록 중 하나를 우연히 꺼내봅니다.
        </span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={closeModal}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          >
            <button
              type="button"
              onClick={closeModal}
              aria-label="닫기"
              className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center text-2xl text-text/80 transition-colors hover:text-pink sm:right-6 sm:top-6"
            >
              ✕
            </button>

            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-y-auto border border-star/20 bg-bg-soft text-left"
            >
              {item && (
                  <>
                    {image && (
                      <div className="relative aspect-video w-full bg-black">
                        <Image
                          key={image.image_path}
                          src={getArchiveImageUrl(image.image_path)}
                          alt={`${item.title} 대표 이미지`}
                          fill
                          sizes="(max-width: 640px) 100vw, 512px"
                          className="object-cover"
                        />
                      </div>
                    )}

                    <div className="flex flex-col gap-3 px-7 py-7 sm:px-8">
                      <span className="font-display text-xs tracking-[0.2em] text-star">
                        {item.date}
                      </span>
                      <h3 className="font-serif-kr text-xl text-text sm:text-2xl">
                        {item.title}
                      </h3>
                      {item.description && (
                        <p className="text-sm text-text-soft sm:text-base">
                          {item.description}
                        </p>
                      )}
                      {item.tags && item.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {item.tags.map((tag) => (
                            <span
                              key={tag}
                              className="border border-white/15 px-2 py-0.5 text-[10px] tracking-[0.05em] text-text-soft"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      {comment && (
                        <div className="mt-2 border-t border-white/10 pt-3">
                          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] tracking-[0.15em] text-star/80">
                            <span aria-hidden>✦</span>
                            <span>그날의 기록</span>
                          </div>
                          <p className="font-serif-kr whitespace-pre-wrap text-sm leading-relaxed text-text-soft">
                            {comment.comment}
                          </p>
                        </div>
                      )}

                      <div className="mt-4 flex justify-end border-t border-white/10 pt-4">
                        <button
                          type="button"
                          onClick={handleOpenRandom}
                          className="border border-text-soft/40 px-5 py-2 text-xs tracking-[0.15em] text-text-soft transition-colors hover:border-star hover:text-star"
                        >
                          [ 다른 추억 보기 ]
                        </button>
                      </div>
                    </div>
                  </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
