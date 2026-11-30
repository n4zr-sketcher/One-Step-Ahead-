import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import {
  createTheme,
  CssBaseline,
  GlobalStyles,
  StyledEngineProvider,
  ThemeProvider,
  useMediaQuery,
} from "@mui/material";

const context = createContext(null);
const key = "one-step-ahead.appearance";
export const choices = ["system", "light", "dark"];
export function useAppearance() {
  return useContext(context);
}

/* One palette for MUI and the CSS tokens in base.css (keep them in step).
   Brand blue, navy and orange come from the school logo. */
export const palettes = {
  light: {
    brand: "#2457e6",
    brandStrong: "#1a44c2",
    navy: "#1d2033",
    accent: "#f7891e",
    bg: "#f4f5f8",
    surface: "#ffffff",
    ink: "#1d2033",
    muted: "#575c72",
    line: "#e5e7ee",
  },
  dark: {
    brand: "#7ea2ff",
    brandStrong: "#a3bdff",
    navy: "#0b1020",
    accent: "#ff9f45",
    bg: "#0e1117",
    surface: "#161a23",
    ink: "#e8ebf2",
    muted: "#a5acbd",
    line: "#2a3040",
  },
};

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
  // Before paint, so the CSS tokens never flash the other theme.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = mode;
  }, [mode]);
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
  const theme = useMemo(() => {
    const p = palettes[mode];
    const dark = mode === "dark";
    return createTheme({
      cssVariables: true,
      palette: {
        mode,
        primary: {
          main: p.brand,
          dark: p.brandStrong,
          contrastText: dark ? "#07101f" : "#ffffff",
        },
        secondary: { main: dark ? "#ffb26b" : "#c2410c" },
        background: { default: p.bg, paper: p.surface },
        text: { primary: p.ink, secondary: p.muted },
        divider: p.line,
      },
      typography: {
        fontFamily:
          '"Plus Jakarta Sans Variable", ui-sans-serif, system-ui, sans-serif',
        body1: { lineHeight: 1.55 },
        button: { textTransform: "none", fontWeight: 650, letterSpacing: 0 },
      },
      shape: { borderRadius: 12 },
      components: {
        MuiButton: {
          defaultProps: { disableElevation: true },
          styleOverrides: {
            root: {
              minHeight: 44,
              // Pill-shaped buttons.
              borderRadius: 999,
              paddingInline: 20,
              transition:
                "background-color 160ms ease, box-shadow 200ms ease, transform 160ms ease",
              "&:active": { transform: "translateY(1px)" },
            },
            // Flat buttons: colour, not shadow, shows the action.
            contained: {
              boxShadow: "none",
              "&:hover": { boxShadow: "none", backgroundColor: p.brandStrong },
            },
            outlined: { borderColor: p.line },
          },
        },
        MuiIconButton: {
          styleOverrides: {
            root: {
              minWidth: 44,
              minHeight: 44,
              borderRadius: 12,
              transition: "background-color 160ms ease",
            },
          },
        },
        MuiOutlinedInput: {
          styleOverrides: {
            root: {
              borderRadius: 12,
              backgroundColor: p.surface,
              transition: "box-shadow 160ms ease",
              "&.Mui-focused": {
                boxShadow: `0 0 0 4px ${dark ? "rgb(134 175 255 / 0.2)" : "rgb(29 95 214 / 0.14)"}`,
              },
            },
            notchedOutline: { borderColor: p.line },
          },
        },
        MuiPaper: {
          styleOverrides: { rounded: { borderRadius: 16 } },
        },
        MuiDialog: {
          styleOverrides: {
            paper: {
              borderRadius: 20,
              border: `1px solid ${p.line}`,
              backgroundImage: "none",
              boxShadow: "0 24px 64px -16px rgb(7 13 26 / 0.45)",
            },
          },
        },
        MuiBackdrop: {
          styleOverrides: {
            root: {
              backgroundColor: "rgb(7 13 26 / 0.5)",
              backdropFilter: "blur(4px)",
            },
            invisible: {
              backgroundColor: "transparent",
              backdropFilter: "none",
            },
          },
        },
        MuiDialogTitle: {
          styleOverrides: {
            root: { fontWeight: 750, letterSpacing: "-0.02em" },
          },
        },
        MuiAlert: {
          styleOverrides: { root: { borderRadius: 12, alignItems: "center" } },
        },
        MuiChip: {
          styleOverrides: {
            root: { borderRadius: 999, fontWeight: 600 },
            outlined: { borderColor: p.line },
          },
        },
        MuiSnackbarContent: {
          styleOverrides: {
            root: {
              borderRadius: 14,
              backgroundColor: dark ? "#e8eef9" : p.navy,
              color: dark ? "#0b1630" : "#ffffff",
              boxShadow: "0 16px 40px -12px rgb(7 13 26 / 0.5)",
            },
          },
        },
        MuiToggleButton: {
          styleOverrides: {
            root: {
              textTransform: "none",
              fontWeight: 600,
              borderColor: p.line,
              color: p.muted,
              // No colour fade: a half-way colour pair can fail contrast.
              transition: "border-color 160ms ease",
              "&.Mui-selected": {
                color: dark ? "#07101f" : "#ffffff",
                backgroundColor: p.brand,
                "&:hover": { backgroundColor: p.brandStrong },
              },
            },
          },
        },
        MuiToggleButtonGroup: {
          styleOverrides: { root: { borderRadius: 12 } },
        },
        MuiTab: {
          styleOverrides: { root: { textTransform: "none", fontWeight: 650 } },
        },
        MuiTooltip: {
          styleOverrides: {
            tooltip: { borderRadius: 8, fontSize: "0.8125rem" },
          },
        },
        MuiSkeleton: {
          defaultProps: { animation: "wave" },
          styleOverrides: {
            root: {
              backgroundColor: dark
                ? "rgb(134 175 255 / 0.1)"
                : "rgb(29 95 214 / 0.07)",
            },
            rounded: { borderRadius: 16 },
          },
        },
        MuiLinearProgress: {
          styleOverrides: {
            root: { height: 3, backgroundColor: "transparent" },
            bar: {
              background: `linear-gradient(90deg, ${p.brand}, ${p.accent})`,
            },
          },
        },
        MuiCssBaseline: {
          styleOverrides: { ":root": { colorScheme: mode } },
        },
      },
    });
  }, [mode]);
  return (
    <context.Provider value={{ preference, apply, mode }}>
      <StyledEngineProvider enableCssLayer>
        <GlobalStyles styles="@layer theme, base, mui, components, utilities;" />
        <ThemeProvider theme={theme}>
          <CssBaseline />
          {children}
        </ThemeProvider>
      </StyledEngineProvider>
    </context.Provider>
  );
}
