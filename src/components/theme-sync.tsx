"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";

export function ThemeSync({ theme }: { theme: string }) {
  const { setTheme } = useTheme();
  const done = useRef(false);

  useEffect(() => {
    if (!done.current && ["light", "dark", "system"].includes(theme)) {
      setTheme(theme);
      done.current = true;
    }
  }, [theme, setTheme]);

  return null;
}
