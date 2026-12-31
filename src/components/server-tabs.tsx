"use client";

import { useState, type ReactNode } from "react";
import {
  Camera,
  FolderOpen,
  History,
  LayoutDashboard,
  Settings,
  Terminal,
  Users,
  Puzzle,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  overview: LayoutDashboard,
  console: Terminal,
  files: FolderOpen,
  snapshots: Camera,
  subusers: Users,
  activity: History,
  settings: Settings,
  plugin: Puzzle,
};

export interface TabDef {
  id: string;
  label: string;
  icon: keyof typeof ICONS | string;
  content: ReactNode;
}

export function ServerTabs({ tabs, defaultTab = "overview" }: { tabs: TabDef[]; defaultTab?: string }) {
  const [active, setActive] = useState(defaultTab);
  const current = tabs.find((t) => t.id === active) ?? tabs[0];

  return (
    <div>
      <div className="mb-6 flex flex-wrap gap-1 border-b border-border">
        {tabs.map((t) => {
          const Icon = ICONS[t.icon] ?? LayoutDashboard;
          const isActive = t.id === current.id;
          return (
            <button
              key={t.id}
              onClick={() => setActive(t.id)}
              className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? "border-accent text-foreground"
                  : "border-transparent text-muted hover:border-border hover:text-foreground"
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>
      <div>{current.content}</div>
    </div>
  );
}
