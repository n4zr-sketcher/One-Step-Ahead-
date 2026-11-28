import { createContext, useContext, useMemo, useState } from "react";
import {
  createTheme,
  CssBaseline,
  ThemeProvider,
  useMediaQuery,
} from "@mui/material";

const context = createContext(null);
const key = "one-step-ahead.appearance";
export const choices = ["system", "light", "dark"];
export function useAppearance() {
  return useContext(context);
}
export function AppearanceProvider({ children }) {
  const [preference, setPreference] = useState(() => {
    try {
      const value = localStorage.getItem(key);
      return choices.includes(value) ? value : "system";
    } catch {
      return "system";
    }
  });
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  const mode =
    preference === "system" ? (prefersDark ? "dark" : "light") : preference;
  function apply(value) {
    if (!choices.includes(value)) return false;
    setPreference(value);
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }
  const theme = useMemo(
    () =>
      createTheme({
        cssVariables: true,
        palette: {
          mode,
          primary: { main: mode === "dark" ? "#9fc5ff" : "#1459ae" },
          background: {
            default: mode === "dark" ? "#101b2a" : "#f4f7fa",
            paper: mode === "dark" ? "#19283a" : "#ffffff",
          },
          text: {
            primary: mode === "dark" ? "#f1f5fb" : "#18273a",
            secondary: mode === "dark" ? "#bdcbdc" : "#506078",
          },
          divider: mode === "dark" ? "#394c63" : "#d9e1eb",
        },
        typography: {
          fontFamily: '"DM Sans Variable", sans-serif',
          body1: { lineHeight: 1.5 },
          button: { textTransform: "none", fontWeight: 650 },
        },
        shape: { borderRadius: 12 },
        components: {
          MuiButton: {
            defaultProps: { disableElevation: true },
            styleOverrides: { root: { minHeight: 44 } },
          },
          MuiIconButton: {
            styleOverrides: { root: { minWidth: 44, minHeight: 44 } },
          },
          MuiCssBaseline: {
            styleOverrides: { ":root": { colorScheme: mode } },
          },
        },
      }),
    [mode],
  );
  return (
    <context.Provider value={{ preference, apply, mode }}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </context.Provider>
  );
}
