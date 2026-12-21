"use client";

import { useSyncExternalStore } from "react";
import {
  chooseTheme,
  currentTheme,
  DEFAULT_THEME,
  onThemeChange,
  THEMES,
  type ThemeId,
} from "@/lib/theme";

const BARS = [35, 45, 60, 80, 100, 70, 40, 30, 45, 65, 75, 50];

/** A small drawing of the site. data-theme gives it that theme's own colours. */
function Preview({ theme }: { theme: ThemeId }) {
  return (
    <span
      data-theme={theme}
      aria-hidden="true"
      className="block overflow-hidden rounded-[5px] border border-line bg-paper"
    >
      <span className="flex items-center gap-1.5 bg-deep px-3 py-2.5">
        <span className="size-2 rounded-full bg-spark" />
        <span className="h-1.5 w-12 rounded-full bg-white" />
        <span className="ml-auto h-4 w-12 rounded-[3px] bg-accent" />
      </span>
      <span className="flex gap-3 p-3">
        <span className="w-2/5 shrink-0 rounded-photo bg-tint" />
        <span className="min-w-0 flex-1 py-0.5">
          <span className="block h-2.5 w-4/5 rounded-full bg-ink" />
          <span className="mt-2 block h-1.5 w-full rounded-full bg-soft" />
          <span className="mt-1.5 block h-1.5 w-3/5 rounded-full bg-soft" />
          <span className="mt-3 flex h-9 items-end gap-0.5 border-b border-line">
            {BARS.map((height, index) => (
              <span
                key={index}
                style={{ height: `${height}%` }}
                className={`flex-1 rounded-t-[1px] ${height === 100 ? "bg-primary" : "bg-primary-soft"}`}
              />
            ))}
          </span>
        </span>
      </span>
    </span>
  );
}

export function ThemePicker() {
  const current = useSyncExternalStore(onThemeChange, currentTheme, () => DEFAULT_THEME.id);
  return (
    <fieldset>
      <legend className="type-wide text-2xl sm:text-3xl">Theme</legend>
      <p className="mt-2 text-soft">Your choice is saved in this browser.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {THEMES.map((theme) => (
          <label
            key={theme.id}
            className="block rounded-control border-2 border-line p-3 hover:border-edge has-checked:border-primary"
          >
            <Preview theme={theme.id} />
            <span className="mt-3 flex items-start gap-2.5">
              <input
                type="radio"
                name="theme"
                value={theme.id}
                checked={current === theme.id}
                onChange={() => chooseTheme(theme.id)}
                className="mt-1 size-4.5 shrink-0 accent-primary"
              />
              <span>
                <span className="block font-semibold">{theme.name}</span>
                <span className="block text-[0.95rem] text-soft">{theme.detail}</span>
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
