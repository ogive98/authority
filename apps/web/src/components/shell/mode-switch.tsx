"use client";

import { Moon, Sun, type LucideIcon } from "lucide-react";
import { ASwitch } from "@/components/a/a-switch";
import { cn } from "@/lib/utils";

type ModeSwitchProps = {
  label: string;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  icon: LucideIcon;
  className?: string;
};

/** Icon + iOS switch — PATCH, theme, future modes. */
export function ModeSwitch({
  label,
  checked,
  onCheckedChange,
  icon: Icon,
  className,
}: ModeSwitchProps) {
  return (
    <div
      className={cn("inline-flex items-center gap-2", className)}
      title={label}
    >
      <Icon
        className="h-4 w-4 text-a-fg-muted"
        strokeWidth={1.75}
        aria-hidden
      />
      <ASwitch
        size="sm"
        label={label}
        checked={checked}
        onCheckedChange={onCheckedChange}
      />
    </div>
  );
}

export function ThemeModeSwitch({
  theme,
  onThemeChange,
  title = "Thème",
  labelDark = "Passer en mode sombre",
  labelLight = "Passer en mode clair",
}: {
  theme: "dark" | "light";
  onThemeChange: (t: "dark" | "light") => void;
  title?: string;
  labelDark?: string;
  labelLight?: string;
}) {
  const isDark = theme === "dark";
  return (
    <div className="inline-flex items-center gap-2" title={title}>
      <Sun className="h-4 w-4 text-a-fg-muted" strokeWidth={1.75} aria-hidden />
      <ASwitch
        size="sm"
        label={isDark ? labelLight : labelDark}
        checked={isDark}
        onCheckedChange={(dark) => onThemeChange(dark ? "dark" : "light")}
      />
      <Moon className="h-4 w-4 text-a-fg-muted" strokeWidth={1.75} aria-hidden />
    </div>
  );
}
