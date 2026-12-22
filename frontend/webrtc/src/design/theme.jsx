import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export const THEME_KEY = "videomeet-theme";
export const THEME_MODES = ["light", "dark", "auto"];

function readStored() {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return THEME_MODES.includes(value) ? value : "light";
  } catch {
    return "light";
  }
}
const darkQuery = () => typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;

const ThemeContext = createContext({ mode: "light", resolved: "light", setMode: () => {} });

// Light, Dark or Auto (follows the system). Persisted locally; light is the default.
export function ThemeProvider({ children }) {
  const [mode, setModeState] = useState(readStored);
  const [systemDark, setSystemDark] = useState(() => Boolean(darkQuery()?.matches));
  useEffect(() => {
    const query = darkQuery();
    if (!query) return undefined;
    const update = () => setSystemDark(query.matches);
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);
  const setMode = useCallback(next => {
    if (!THEME_MODES.includes(next)) return;
    setModeState(next);
    try { window.localStorage.setItem(THEME_KEY, next); } catch { /* storage unavailable: keep the choice for this visit */ }
  }, []);
  const resolved = mode === "auto" ? (systemDark ? "dark" : "light") : mode;
  const value = useMemo(() => ({ mode, resolved, setMode }), [mode, resolved, setMode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
