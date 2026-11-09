"use client";

import { motion, useReducedMotion } from "motion/react";
import { useRef } from "react";

type Line = readonly [number, number, number, number, number?];
const absent: Line = [12, 12, 12, 12, 0];
const arrow: readonly Line[] = [[4, 12, 20, 12], [13, 5, 20, 12], [13, 19, 20, 12]];
const shapes = {
  menu: { lines: [[4, 6, 20, 6], [4, 12, 20, 12], [4, 18, 20, 18]], turn: 0 },
  close: { lines: [[4, 12, 20, 12], absent, [12, 4, 12, 20]], turn: 45 },
  down: { lines: arrow, turn: 90 },
  up: { lines: arrow, turn: 270 },
  right: { lines: arrow, turn: 0 },
  play: { lines: [[8, 5, 8, 19], [8, 5, 19, 12], [8, 19, 19, 12]], turn: 0 },
  pause: { lines: [[8, 5, 8, 19], absent, [16, 5, 16, 19]], turn: 0 },
  check: { lines: [[4, 12, 9, 17], [9, 17, 20, 6], absent], turn: 0 },
} satisfies Record<string, { lines: readonly Line[]; turn: number }>;

export function MorphIcon({ name, size = 20 }: { name: keyof typeof shapes; size?: number }) {
  const reduce = useReducedMotion();
  const { lines, turn } = shapes[name];
  const prior = useRef(turn);
  const rotation = prior.current + ((turn - prior.current) % 360 + 540) % 360 - 180;
  prior.current = rotation;
  const transition = reduce ? { duration: 0 } : { type: "spring" as const, stiffness: 380, damping: 32 };
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" className="icon">
      <motion.g initial={false} animate={{ rotate: rotation }} transition={transition} style={{ transformOrigin: "12px 12px", transformBox: "view-box" }}>
        {lines.map(([x1, y1, x2, y2, opacity = 1], index) => (
          <motion.line key={index} initial={false} animate={{ x1, y1, x2, y2, opacity }} transition={transition} />
        ))}
      </motion.g>
    </svg>
  );
}

const paths = {
  arrow: "M4 12h15m-6-6 6 6-6 6",
  external: "M13 5h6v6m0-6-9 9m8-1v6H5V6h6",
  wallet: "M4 6h14a2 2 0 0 1 2 2v10H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h13m3 5h-5a2 2 0 0 0 0 4h5m-5-2h.01",
  qr: "M3 3h6v6H3zm12 0h6v6h-6zM3 15h6v6H3zm12 0h3v3h3m-6 3h3m3-6v3m0 3h.01",
  receipt: "M6 3l3 2 3-2 3 2 3-2v18l-3-2-3 2-3-2-3 2zM9 9h6m-6 4h6",
  bolt: "m13 2-8 12h6l-1 8 9-12h-7z",
  link: "M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2",
  copy: "M8 8h11v12H8zM5 16H4V4h11v1",
  line: "m3 17 5-6 4 3 8-8",
  candle: "M6 3v4m0 8v6M3 7h6v8H3zm12-4v2m0 8v8m-3-16h6v8h-6z",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zm5-2 4.5 4.5",
  chevron: "m9 6 6 6-6 6",
  back: "M20 12H4m6 6-6-6 6-6",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-14v5l3 2",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-10v5m0-8h.01",
} as const;

export function Icon({ name, size = 19 }: { name: keyof typeof paths; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="icon"><path d={paths[name]} /></svg>;
}
