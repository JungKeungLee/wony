"use client";

import { useRef, useState } from "react";
import { motion } from "framer-motion";
import type { MonthlyStat } from "@/lib/types";
import { formatHms } from "@/data/broadcastStats";
import { countUpText, useCountUpOnView } from "@/lib/useCountUpOnView";

const MONTH_LABELS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

type Mode = "broadcasts" | "hours";

/** 막대 높이에 쓰는 값: 방송 횟수 또는 방송 시간(초). */
const valueOf = (d: MonthlyStat, mode: Mode) => (mode === "hours" ? d.durationSeconds : d.broadcasts);

export default function MonthlyBarChart({ data }: { data: MonthlyStat[] }) {
  const [mode, setMode] = useState<Mode>("broadcasts");
  const max = Math.max(...data.map((d) => valueOf(d, mode)), 1);
  // 차트가 화면에 처음 들어올 때 막대와 숫자를 함께 시작한다(한 번만). 이후 방송 횟수/시간을
  // 바꾸면 숫자는 바로 최종값으로 바뀐다.
  const chartRef = useRef<HTMLDivElement>(null);
  const { inView, progress } = useCountUpOnView(chartRef);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center justify-center gap-4 text-xs tracking-[0.15em]">
        <button
          type="button"
          onClick={() => setMode("broadcasts")}
          className={`transition-colors ${
            mode === "broadcasts" ? "text-pink" : "text-text-soft hover:text-text"
          }`}
        >
          방송 횟수
        </button>
        <span aria-hidden className="text-text-soft/30">
          /
        </span>
        <button
          type="button"
          onClick={() => setMode("hours")}
          className={`transition-colors ${
            mode === "hours" ? "text-pink" : "text-text-soft hover:text-text"
          }`}
        >
          방송 시간
        </button>
      </div>

      <div ref={chartRef} className="flex items-end justify-between gap-1.5 sm:gap-3">
        {data.map((d, i) => {
          const value = valueOf(d, mode);
          const heightPct = Math.max((value / max) * 100, 4);
          return (
            <div key={d.month} className="flex flex-1 flex-col items-center gap-2">
              {/* 방송 시간은 "310:42:07"(시:분:초, 24시간 넘어도 누적 그대로)로 보여준다. 모바일에서는
                  11개 막대 폭이 좁아 세로쓰기로 세워 잘리지 않게 하고, sm 이상에서는 가로로 둔다. */}
              <span
                className={`text-[10px] tabular-nums text-text-soft sm:text-xs ${
                  mode === "hours" ? "[writing-mode:vertical-rl] sm:[writing-mode:horizontal-tb]" : ""
                }`}
              >
                {countUpText(mode === "hours" ? formatHms(value) : String(value), progress)}
              </span>
              <div className="flex h-28 w-full items-end sm:h-40">
                <motion.div
                  initial={{ height: 0 }}
                  animate={inView ? { height: `${heightPct}%` } : undefined}
                  transition={{ duration: 0.8, ease: "easeOut", delay: i * 0.04 }}
                  className="w-full bg-gradient-to-t from-star/40 to-pink/70"
                />
              </div>
              <span className="text-[9px] tracking-[0.1em] text-text-soft sm:text-[10px]">
                {MONTH_LABELS[d.month - 1]}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
