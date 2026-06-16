// ============================================
//  GrowthPathPanel.tsx
//
//  Replaces the old Bird Messages panel. Shows this week's Growth Path as a
//  small journey: the EQ area to focus on (and which flower to talk with), the
//  weekly steps with live progress, the expected outcome, and where next week
//  is heading. Data from GET /api/growth-path (deterministic; see
//  src/lib/growthPath.ts). Read-only, warm, non-clinical.
// ============================================

"use client";

import { useFetchJson } from "@/hooks/useFetchJson";

type EQArea =
  | "SELF_AWARENESS"
  | "SELF_REGULATION"
  | "MOTIVATION"
  | "EMPATHY"
  | "SOCIAL_SKILLS";

type GrowthTargets = {
  dailyTasks: number;
  guidedConversations: number;
  reflections: number;
};

type GrowthPath = {
  focusComponent: EQArea;
  focusLabel: string;
  focusFlowerKey: string;
  focusFlowerName: string;
  conversationHint: string;
  reason: string;
  targets: GrowthTargets;
  progress: GrowthTargets;
  expectedOutcome: string;
  message: string;
  nextFocusComponent: EQArea;
  nextFocusLabel: string;
  forwardMessage: string;
  startDate: string;
  endDate: string;
};

// Same area colors as the EQ radar (EQDashboard) so focus reads consistently.
const AREA_COLOR: Record<EQArea, string> = {
  SELF_AWARENESS: "#e0b32f",
  SELF_REGULATION: "#9a8fd0",
  MOTIVATION: "#ef9526",
  EMPATHY: "#6f87c4",
  SOCIAL_SKILLS: "#e07ea3",
};

const FLOWER_ICON: Record<string, string> = {
  daisy: "🌼",
  lavender: "🌿",
  sunflower: "🌻",
  iris: "🪻",
  rose: "🌸",
};

// One step in the weekly path: a label, its done/target progress, and a bar.
function PathStep({
  label,
  done,
  target,
  color,
  hint,
}: {
  label: string;
  done: number;
  target: number;
  color: string;
  hint?: string;
}) {
  const pct = target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0;
  const reached = target > 0 && done >= target;
  return (
    <div style={{ display: "flex", gap: 11, alignItems: "flex-start" }}>
      {/* status dot */}
      <span
        style={{
          flex: "0 0 auto",
          width: 20,
          height: 20,
          marginTop: 1,
          borderRadius: "50%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 11,
          fontWeight: 800,
          color: reached ? "#fff" : color,
          background: reached ? color : `${color}22`,
          border: `1.5px solid ${color}${reached ? "" : "55"}`,
        }}
        aria-hidden
      >
        {reached ? "✓" : ""}
      </span>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: 8,
            marginBottom: 5,
          }}
        >
          <span
            style={{
              fontSize: 13.5,
              fontWeight: 700,
              color: "var(--g-ink, #3a3228)",
            }}
          >
            {label}
          </span>
          <span style={{ fontSize: 12, fontWeight: 800, color }}>
            {Math.min(done, target)} / {target}
          </span>
        </div>
        {hint && (
          <p
            style={{
              fontSize: 11.5,
              color: "var(--g-ink-soft, #9a8f7d)",
              margin: "0 0 6px",
            }}
          >
            {hint}
          </p>
        )}
        <div
          style={{
            height: 6,
            borderRadius: 99,
            background: "rgba(122,110,96,0.16)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${pct}%`,
              height: "100%",
              borderRadius: 99,
              background: color,
              transition: "width 0.4s ease",
            }}
          />
        </div>
      </div>
    </div>
  );
}

export function GrowthPathPanel({ onClose }: { onClose: () => void }) {
  const { data, loading, error } = useFetchJson<GrowthPath>("/api/growth-path");

  const color = data ? AREA_COLOR[data.focusComponent] : "#7a9e72";
  const icon = data ? FLOWER_ICON[data.focusFlowerKey] ?? "🌱" : "🌱";

  return (
    <>
      <div
        className="garden-scene-panel-backdrop"
        onClick={onClose}
        aria-hidden
      />
      <div
        className="bird-msg-panel"
        role="dialog"
        aria-label="Энэ долоо хоногийн өсөлтийн зам"
      >
        {/* Gradient header tinted toward the focus area's color */}
        <header
          className="bird-msg-header"
          style={{
            background: `linear-gradient(135deg, ${color}d9 0%, ${color}99 52%, #e9c79a 100%)`,
          }}
        >
          <button
            type="button"
            className="bird-msg-close"
            onClick={onClose}
            aria-label="Хаах"
          >
            ×
          </button>
          <div className="bird-msg-header-icon" aria-hidden>
            🕊️
          </div>
          <h2 className="bird-msg-title">Энэ долоо хоногийн төлөвлөгөө</h2>
        </header>

        <div className="bird-msg-list">
          {loading && <p className="bird-msg-state">Ачаалж байна…</p>}
          {error && <p className="bird-msg-error">{error}</p>}

          {data && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {/* Focus hero */}
          <div style={{ display: "flex", gap: 13, alignItems: "center" }}>
            <span
              style={{
                flex: "0 0 auto",
                width: 52,
                height: 52,
                borderRadius: 16,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 26,
                background: `${color}1e`,
                border: `1.5px solid ${color}44`,
              }}
              aria-hidden
            >
              {icon}
            </span>
            <div style={{ minWidth: 0 }}>
              <p style={eyebrow}>Анхаарах хэсэг</p>
              <p
                style={{
                  fontSize: 18,
                  fontWeight: 800,
                  color,
                  lineHeight: 1.2,
                  margin: "2px 0 0",
                }}
              >
                {data.focusLabel}
              </p>
            </div>
          </div>

          {/* Why */}
          <p style={bodyText}>{data.reason}</p>

          {/* This week's path */}
          <div>
            <p style={eyebrow}>Энэ долоо хоногийн зам</p>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 13,
                marginTop: 10,
              }}
            >
              <PathStep
                label="Өдрийн даалгавраа хийх"
                done={data.progress.dailyTasks}
                target={data.targets.dailyTasks}
                color={color}
              />
              <PathStep
                label="Яриа өрнүүлэх"
                hint={data.conversationHint}
                done={data.progress.guidedConversations}
                target={data.targets.guidedConversations}
                color={color}
              />
              <PathStep
                label="Эргэцүүлэл хийх"
                hint="Нуурт нэг бодлоо тавьж, өдрөө эргэцүүл"
                done={data.progress.reflections}
                target={data.targets.reflections}
                color={color}
              />
            </div>
          </div>

          {/* Expected result */}
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 14,
              background: "rgba(122,158,114,0.1)",
            }}
          >
            <p style={eyebrow}>Хүлээгдэж буй үр дүн</p>
            <p style={{ ...bodyText, marginTop: 6 }}>{data.expectedOutcome}</p>
          </div>

          {/* Forward — next week */}
          <div
            style={{
              display: "flex",
              gap: 11,
              alignItems: "flex-start",
              padding: "12px 14px",
              borderRadius: 14,
              border: "1px dashed rgba(122,110,96,0.3)",
            }}
          >
            <span style={{ fontSize: 16, lineHeight: 1.4 }} aria-hidden>
              →
            </span>
            <div>
              <p style={eyebrow}>Дараагийн алхам</p>
              <p style={{ ...bodyText, marginTop: 6 }}>
                {data.forwardMessage}
              </p>
            </div>
          </div>

          {/* Warm closing message */}
          <p
            style={{
              fontSize: 13,
              fontStyle: "italic",
              color: "var(--g-ink-soft, #7a6e60)",
              lineHeight: 1.6,
              margin: 0,
            }}
          >
            {data.message}
          </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

const eyebrow: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  color: "var(--g-ink-soft, #9a8f7d)",
  margin: 0,
};

const bodyText: React.CSSProperties = {
  fontSize: 13.5,
  color: "var(--g-ink, #3a3228)",
  lineHeight: 1.6,
  margin: 0,
};
