// ============================================
//  MobileGardenStatic.tsx
//
//  Mobile garden — a STATIC framed scene (the portrait painting) rather
//  than the desktop pannable world. Navigation is the bottom tab bar; the
//  three landmarks (tree / greenhouse / pond) are tappable hotspots over
//  the art, and the user's flowers are laid out across the foreground
//  meadow.
//
//  Flower placement here is intentionally decoupled from gardenGrid.ts
//  (which is mapped to the wide desktop painting): flowers are distributed
//  along the meadow by index so they always sit on grass, regardless of the
//  posX/posY the planting API stored for the desktop layout.
// ============================================

"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useFetchJson } from "@/hooks/useFetchJson";
import { FlowerSprite } from "./FlowerSprite";
import { MoodPill } from "./MoodPill";
import type { FlowerSummary } from "./types";

const PORTRAIT_SRC = "/garden/garden-portrait.png";

const SPECIES_CATEGORY: Record<string, string> = {
  daisy: "self-awareness",
  lavender: "self-regulation",
  sunflower: "motivation",
  iris: "empathy",
  rose: "social-skills",
};

const FILTERS: { key: string; label: string; color?: string; art?: string }[] = [
  { key: "all", label: "Бүгд" },
  { key: "self-awareness", label: "Өөрийгөө таних", color: "#d8c27a", art: "/garden/daisy.png" },
  { key: "self-regulation", label: "Өөрийгөө зохицуулах", color: "#b6a8cf", art: "/garden/lavender.png" },
  { key: "motivation", label: "Урам зориг", color: "#F9A825", art: "/garden/sunflower.png" },
  { key: "empathy", label: "Бусдыг ойлгох", color: "#9b8ec4", art: "/garden/Iris.png" },
  { key: "social-skills", label: "Бусадтай харилцах", color: "#cf8aa0", art: "/garden/rose.png" },
];

// Ambient drifting leaves (viewport layer). Tasteful count — enough to feel
// alive without clutter. Colors echo the garden palette.
const LEAVES = [
  { left: "6%", color: "#c9a94a", w: 7, h: 12, dur: "16s", delay: "0s", dx: "60px", rot: "320deg" },
  { left: "16%", color: "#9aa87f", w: 6, h: 10, dur: "21s", delay: "-6s", dx: "-44px", rot: "280deg" },
  { left: "27%", color: "#cf8aa0", w: 6, h: 11, dur: "18s", delay: "-3s", dx: "70px", rot: "360deg" },
  { left: "38%", color: "#b6a8cf", w: 5, h: 9, dur: "23s", delay: "-11s", dx: "-36px", rot: "300deg" },
  { left: "49%", color: "#d8c27a", w: 7, h: 12, dur: "17s", delay: "-8s", dx: "54px", rot: "380deg" },
  { left: "60%", color: "#9aa87f", w: 6, h: 10, dur: "20s", delay: "-2s", dx: "-58px", rot: "260deg" },
  { left: "70%", color: "#cf8aa0", w: 5, h: 9, dur: "15s", delay: "-9s", dx: "46px", rot: "340deg" },
  { left: "80%", color: "#c9a94a", w: 7, h: 11, dur: "24s", delay: "-5s", dx: "-50px", rot: "300deg" },
  { left: "90%", color: "#b6a8cf", w: 6, h: 10, dur: "19s", delay: "-13s", dx: "40px", rot: "360deg" },
  { left: "33%", color: "#d8c27a", w: 5, h: 9, dur: "22s", delay: "-15s", dx: "-30px", rot: "320deg" },
  { left: "54%", color: "#9aa87f", w: 6, h: 11, dur: "16s", delay: "-4s", dx: "64px", rot: "300deg" },
  { left: "75%", color: "#cf8aa0", w: 5, h: 9, dur: "21s", delay: "-7s", dx: "-42px", rot: "280deg" },
];

// Fireflies (night only) — scattered low over the meadow/midground.
const FIREFLIES = [
  { left: "12%", top: "62%", fdur: "7s", tdur: "2.4s", delay: "0s" },
  { left: "24%", top: "55%", fdur: "8.5s", tdur: "3s", delay: "-1.5s" },
  { left: "33%", top: "68%", fdur: "6.5s", tdur: "2.2s", delay: "-3s" },
  { left: "46%", top: "58%", fdur: "9s", tdur: "2.8s", delay: "-0.8s" },
  { left: "57%", top: "64%", fdur: "7.5s", tdur: "2.5s", delay: "-2.2s" },
  { left: "66%", top: "54%", fdur: "8s", tdur: "3.2s", delay: "-4s" },
  { left: "75%", top: "66%", fdur: "6.8s", tdur: "2.3s", delay: "-1s" },
  { left: "85%", top: "60%", fdur: "9.5s", tdur: "2.9s", delay: "-3.6s" },
  { left: "40%", top: "72%", fdur: "7.2s", tdur: "2.6s", delay: "-5s" },
  { left: "20%", top: "70%", fdur: "8.2s", tdur: "3.1s", delay: "-2.6s" },
];

// Lay flowers out across the foreground meadow (rows of 4, stacking back/up).
// Returns viewport-relative percentages used as the sprite's left/top.
function meadowPos(i: number, total: number): { x: number; y: number } {
  const perRow = 4;
  const row = Math.floor(i / perRow);
  const inRow = i % perRow;
  const rowCount = Math.min(perRow, total - row * perRow);
  const x = rowCount === 1 ? 50 : 14 + inRow * (72 / (rowCount - 1));
  // Foreground grass: front row sits below the pond, later rows step back/up,
  // staying clear of the bottom controls.
  const y = 72 - row * 8;
  return { x, y: Math.max(50, y) };
}

export function MobileGardenStatic({
  onOpenWorkshop,
  onOpenTaskTree,
  onOpenPond,
  onOpenFlowerChat,
  nightMode = false,
  refetchKey = 0,
}: {
  onOpenWorkshop: () => void;
  onOpenTaskTree: () => void;
  onOpenPond: () => void;
  onOpenFlowerChat: (flowerId: string) => void;
  nightMode?: boolean;
  refetchKey?: number;
}) {
  const { data: flowers, refetch } =
    useFetchJson<FlowerSummary[]>("/api/flowers");
  const [filter, setFilter] = useState("all");

  // Refetch when the shell signals a garden change (planting / Ably update).
  useEffect(() => {
    if (refetchKey > 0) refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refetchKey]);

  const visible = (flowers ?? []).filter(
    (f) => filter === "all" || SPECIES_CATEGORY[f.species.key] === filter,
  );

  return (
    <div className={"mgs-root" + (nightMode ? " night" : "")}>
      {/* Static painted backdrop */}
      <div className="mgs-bg" aria-hidden>
        <Image
          src={PORTRAIT_SRC}
          alt=""
          fill
          priority
          sizes="100vw"
          style={{ objectFit: "cover", objectPosition: "center top" }}
        />
        <div className="mgs-scrim" />
      </div>

      {/* Night: moon + cool moonlight wash */}
      {nightMode && (
        <>
          <div className="mgs-moonlight" aria-hidden />
          <div className="mgs-moon" aria-hidden />
        </>
      )}

      {/* Ambient drifting leaves */}
      <div className="mgs-ambient" aria-hidden>
        {LEAVES.map((d, i) => (
          <span
            key={i}
            className="mgs-leaf"
            style={
              {
                left: d.left,
                width: d.w,
                height: d.h,
                background: d.color,
                "--ldur": d.dur,
                "--ldelay": d.delay,
                "--drift-x": d.dx,
                "--drift-rot": d.rot,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* Fireflies — night only */}
      {nightMode && (
        <div className="mgs-fireflies" aria-hidden>
          {FIREFLIES.map((f, i) => (
            <span
              key={i}
              className="mgs-firefly"
              style={
                {
                  left: f.left,
                  top: f.top,
                  "--fdur": f.fdur,
                  "--tdur": f.tdur,
                  "--fdelay": f.delay,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      {/* Landmark hotspots over the painting → open their panels */}
      <button
        type="button"
        className="mgs-hotspot mgs-tree"
        onClick={onOpenTaskTree}
        aria-label="Даалгаврын мод нээх"
      />
      <button
        type="button"
        className="mgs-hotspot mgs-greenhouse"
        onClick={onOpenWorkshop}
        aria-label="Хүлэмж нээх"
      />
      <button
        type="button"
        className="mgs-hotspot mgs-pond"
        onClick={onOpenPond}
        aria-label="Сэтгэлийн нуур нээх"
      />

      {/* Flowers laid out across the foreground meadow */}
      {visible.map((f, i) => {
        const { x, y } = meadowPos(i, visible.length);
        return (
          <FlowerSprite
            key={f.id}
            flower={{ ...f, posX: x, posY: y }}
            index={i}
            onSelect={() => onOpenFlowerChat(f.id)}
            nightMode={nightMode}
          />
        );
      })}

      {/* Bottom controls — reuse the garden chrome (weather + filters) */}
      <div className="garden-bottom-row">
        <div className="garden-bottom-stack">
          <MoodPill />
        </div>

        <div className="garden-filter-bar">
          {FILTERS.map((f) => {
            const isActive = filter === f.key;
            const dotColor =
              f.color ??
              "conic-gradient(var(--g-lotus), var(--g-gold), var(--g-sage), var(--g-lavender), var(--g-lotus))";
            return (
              <button
                key={f.key}
                type="button"
                title={f.label}
                aria-pressed={isActive}
                className={"garden-filter-pill" + (isActive ? " active" : "")}
                style={
                  isActive && f.color
                    ? {
                        background: `${f.color}26`,
                        boxShadow: `inset 0 0 0 1px ${f.color}66`,
                      }
                    : undefined
                }
                onClick={() => setFilter(f.key)}
              >
                <span className="garden-filter-flower" data-cat={f.key} aria-hidden>
                  {f.art ? (
                    <Image
                      src={f.art}
                      alt=""
                      width={26}
                      height={26}
                      style={{ objectFit: "contain" }}
                    />
                  ) : (
                    <span
                      className="garden-filter-dot"
                      style={{ background: dotColor }}
                    />
                  )}
                </span>
                <span className="garden-filter-label">{f.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
