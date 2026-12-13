import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "throughline:theme";

export function useWorkspaceTheme() {
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {}
  }, [theme]);
  const toggleTheme = useCallback(() => setTheme((c) => (c === "dark" ? "light" : "dark")), []);
  return { theme, toggleTheme };
}
