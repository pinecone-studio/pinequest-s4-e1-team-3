// ============================================
//  useIsMobile.ts
//
//  SSR-safe viewport-width hook. Returns `false` on the server and on
//  the very first client render (so hydration matches the server HTML),
//  then updates to the real value after mount and on every resize.
//
//  Used by the Garden to show a bottom tab bar (instead of the desktop
//  top-bar pill nav) on small/touch screens, while keeping the same
//  pannable painted world.
// ============================================

"use client";

import { useEffect, useState } from "react";

export function useIsMobile(breakpoint = 720): boolean {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [breakpoint]);

  return isMobile;
}
