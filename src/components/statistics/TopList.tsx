"use client";

import { useRef } from "react";
import { motion } from "framer-motion";
import { countUpText, useCountUpOnView } from "@/lib/useCountUpOnView";
import type { TopContentItem } from "@/lib/types";

export default function TopList({
  title,
  items,
  delay = 0,
}: {
  title: string;
  items: TopContentItem[];
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.8, ease: "easeOut", delay }}
      className="flex flex-col gap-4"
    >
      <h3 className="font-display text-xs tracking-[0.3em] text-star">{title}</h3>
      <ol className="flex flex-col gap-3">
        {items.map((item) => (
          <TopListRow key={item.rank} item={item} delay={delay} />
        ))}
      </ol>
    </motion.div>
  );
}

/** 한 줄 - 이 줄이 화면에 처음 들어올 때 숫자를 카운트업한다(한 번만). */
function TopListRow({ item, delay }: { item: TopContentItem; delay: number }) {
  const ref = useRef<HTMLLIElement>(null);
  const { progress } = useCountUpOnView(ref, { delay });
  return (
    <li ref={ref} className="flex items-center gap-4 border border-white/10 bg-bg-soft/50 px-5 py-4">
      <span className="font-display text-2xl text-pink/80">{item.rank}</span>
      <div className="flex flex-1 flex-col text-left">
        <span className="font-serif-kr break-keep text-text">{item.name}</span>
        <span className="break-keep text-xs text-text-soft">{countUpText(item.detail, progress)}</span>
      </div>
    </li>
  );
}
