// ============================================
//  GardenCritters.tsx
//
//  Subtle ambient life: every so often a little critter (the rabbit GIF,
//  background removed → an animated WebP) scurries across the foreground and
//  fades off into the bushes. Deliberately rare and low-opacity so it reads
//  as a fleeting glimpse, not a mascot. Skipped under reduced-motion.
// ============================================

"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";

type Run = {
  id: number;
  dir: "ltr" | "rtl";
  top: number; // % down the viewport (foreground band)
  dur: number; // seconds
  size: number; // px
};

export function GardenCritters() {
  const reduceMotion = useReducedMotion();
  const [run, setRun] = useState<Run | null>(null);

  useEffect(() => {
    if (reduceMotion) return;
    let active = true;
    let t1: ReturnType<typeof setTimeout>;
    let t2: ReturnType<typeof setTimeout>;

    const loop = () => {
      if (!active) return;
      const delay = 24000 + Math.random() * 34000; // 24–58s between sightings
      t1 = setTimeout(() => {
        if (!active) return;
        const dur = 3.4 + Math.random() * 1.6;
        setRun({
          id: Date.now(),
          dir: Math.random() < 0.5 ? "ltr" : "rtl",
          top: 69 + Math.random() * 13, // foreground meadow band
          dur,
          size: 38 + Math.random() * 16,
        });
        t2 = setTimeout(() => {
          if (!active) return;
          setRun(null);
          loop();
        }, dur * 1000 + 500);
      }, delay);
    };
    loop();

    return () => {
      active = false;
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [reduceMotion]);

  if (!run) return null;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={run.id}
      src="/garden/critter-rabbit.webp"
      alt=""
      aria-hidden
      style={{
        position: "absolute",
        left: 0,
        top: `${run.top}%`,
        width: run.size,
        height: "auto",
        zIndex: 8,
        pointerEvents: "none",
        opacity: 0,
        filter: "drop-shadow(0 1px 1.5px rgba(255,255,255,0.45))",
        animation: `garden-critter-${run.dir} ${run.dur}s linear forwards`,
      }}
    />
  );
}
