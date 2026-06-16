// ============================================
//  AmbientSound.tsx
//
//  A small speaker toggle that loops a soft ambient track (wind / leaves)
//  over the garden. Starts OFF and only plays after the user taps it, so it
//  respects browser autoplay rules and never surprises anyone with sound.
//
//  Drop an audio file at /public/garden/ambient.mp3 (a gentle wind/leaves
//  loop). If it's missing the toggle simply does nothing audible.
// ============================================

"use client";

import { useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";

const SRC = "/garden/ambient.mp3";

export function AmbientSound() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [on, setOn] = useState(false);

  function toggle() {
    const next = !on;
    setOn(next);
    const a = audioRef.current;
    if (!a) return;
    if (next) {
      a.volume = 0.32;
      a.play().catch(() => setOn(false)); // file missing / blocked → stay off
    } else {
      a.pause();
    }
  }

  return (
    <>
      <audio ref={audioRef} src={SRC} loop preload="none" />
      <button
        type="button"
        className="garden-icon-pill"
        onClick={toggle}
        aria-label={on ? "Орчны дууг унтраах" : "Орчны дуу асаах"}
        title={on ? "Орчны дууг унтраах" : "Орчны дуу"}
      >
        {on ? (
          <Volume2 size={18} strokeWidth={2.2} aria-hidden />
        ) : (
          <VolumeX size={18} strokeWidth={2.2} aria-hidden />
        )}
      </button>
    </>
  );
}
