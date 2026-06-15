// ============================================
//  MobileTabBar.tsx
//
//  Bottom tab bar for the Garden on small/touch screens. The desktop
//  top-bar pill nav overflows on phones, so on mobile we hide it and
//  put panel navigation down here, thumb-reachable, while the pannable
//  painted world stays exactly as it is on desktop.
// ============================================

"use client";

import {
  Leaf,
  MessageCircle,
  Waves,
  Sprout,
  ListTree,
  HeartHandshake,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { PanelKey } from "./GardenShell";

type TabItem = { key: PanelKey; label: string; Icon: LucideIcon };

const TABS: TabItem[] = [
  { key: "garden", label: "Цэцэрлэг", Icon: Leaf },
  { key: "notes", label: "Чат", Icon: MessageCircle },
  { key: "workshop", label: "Хүлэмж", Icon: Sprout },
  { key: "pond", label: "Нуур", Icon: Waves },
  { key: "tasks", label: "Даалгавар", Icon: ListTree },
  { key: "reflection", label: "Эргэцүүлэл", Icon: HeartHandshake },
];

export function MobileTabBar({
  active,
  onSelect,
}: {
  active: PanelKey;
  onSelect: (key: PanelKey) => void;
}) {
  return (
    <nav className="garden-tabbar" aria-label="Цэцэрлэгийн навигаци">
      {TABS.map(({ key, label, Icon }) => {
        const isActive = active === key;
        return (
          <button
            key={key}
            type="button"
            className={"garden-tab" + (isActive ? " active" : "")}
            aria-current={isActive ? "page" : undefined}
            onClick={() => onSelect(key)}
          >
            <Icon size={21} strokeWidth={2.1} aria-hidden />
            <span className="garden-tab-label">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
