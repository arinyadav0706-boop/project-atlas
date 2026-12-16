import type { Config } from "tailwindcss";
import animatePlugin from "tailwindcss-animate";

// Names for the tokens in globals.css. The rules are in DESIGN.md.

const token = (name: string) => `hsl(var(--${name}))`;

/** Bright for icons and bars, `-ink` for words, `-tint` for the ground behind them. */
const trio = (name: string) => ({
  DEFAULT: token(name),
  ink: token(`${name}-ink`),
  tint: token(`${name}-tint`),
});

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: token("background"),
        surface: token("surface"),
        canvas: token("canvas"),
        "surface-sunken": token("surface-sunken"),
        "surface-raised": token("surface-raised"),
        glass: token("glass"),
        foreground: { DEFAULT: token("foreground"), soft: token("foreground-soft") },
        muted: { DEFAULT: token("muted"), foreground: token("muted-foreground") },
        popover: { DEFAULT: token("popover"), foreground: token("popover-foreground") },
        border: token("border"),
        "border-subtle": token("border-subtle"),
        "border-strong": token("border-strong"),
        line: token("line"),
        input: token("input"),
        accent: {
          DEFAULT: token("accent"),
          foreground: token("accent-foreground"),
          tint: token("accent-tint"),
        },
        // An alias of accent. Four components once used `bg-primary` when it
        // didn't exist, and their selected states were invisible (UX-1).
        primary: {
          DEFAULT: token("primary"),
          foreground: token("primary-foreground"),
          ink: token("primary-ink"),
        },
        brand: token("brand"),
        destructive: {
          DEFAULT: token("destructive"),
          foreground: token("destructive-foreground"),
        },
        success: trio("success"),
        warning: trio("warning"),
        danger: trio("danger"),
        neutral: { DEFAULT: token("neutral") },
        star: { DEFAULT: token("star"), empty: token("star-empty"), edge: token("star-edge") },
        "outline-variant": token("outline-variant"),
        "row-selected": token("row-selected"),
        "sprint-active": token("sprint-active"),
        "danger-line": token("danger-line"),
        "sprint-active-tint": token("sprint-active-tint"),
        "control-off": token("control-off"),
        "success-text": token("success-text"),
        eagle: { DEFAULT: token("eagle"), hover: token("eagle-hover") },
        // Stitch 05b's greys (globals.css).
        gray: { 900: token("gray-900"), 700: token("gray-700"), 500: token("gray-500") },
        hint: token("hint"),
        quiet: token("quiet"),
        "accent-line": token("accent-line"),
        "chip-ink": token("chip-ink"),
        "danger-text": token("danger-text"),
        "toast-success": token("toast-success"),
        info: token("info"),
        // Timesheets (37_timesheets §5.6).
        holiday: { DEFAULT: token("holiday"), ink: token("holiday-ink") },
        "leave-ink": token("leave-ink"),
        cat: {
          blue: trio("cat-blue"),
          orange: trio("cat-orange"),
          violet: trio("cat-violet"),
          green: trio("cat-green"),
          pink: trio("cat-pink"),
          cyan: trio("cat-cyan"),
        },
        type: {
          epic: token("cat-violet"),
          story: token("type-story"),
          task: token("cat-blue"),
          bug: token("cat-pink"),
          subtask: token("type-subtask"),
        },
        solid: {
          blue: token("solid-blue"),
          orange: token("solid-orange"),
          violet: token("solid-violet"),
          green: token("solid-green"),
          pink: token("solid-pink"),
          cyan: token("solid-cyan"),
        },
        tooltip: token("tooltip"),
      },
      backgroundImage: {
        action: "var(--action)",
        "action-stitch": "var(--action-stitch)",
        "action-stitch-hover": "var(--action-stitch-hover)",
        "action-stitch-diagonal": "var(--action-stitch-diagonal)",
      },
      borderRadius: {
        // By role, for new code.
        badge: "6px",
        control: "8px",
        field: "10px",
        menu: "12px",
        card: "14px",
        dialog: "16px",
        // Older names that pages already use. Tailwind's own md, lg, xl and 2xl
        // keep their standard sizes, because the Stitch code relies on them.
        chip: "6px",
        panel: "14px",
      },
      // Nothing below 11px. `micro` is for table headers, pills and counts.
      fontSize: {
        kpi: [
          "28px",
          { lineHeight: "34px", fontWeight: "600", letterSpacing: "-0.02em" },
        ],
        "page-title": [
          "22px",
          { lineHeight: "28px", fontWeight: "600", letterSpacing: "-0.015em" },
        ],
        section: [
          "15px",
          { lineHeight: "22px", fontWeight: "600", letterSpacing: "-0.006em" },
        ],
        body: ["14px", { lineHeight: "20px" }],
        control: ["13px", { lineHeight: "18px" }],
        label: ["12px", { lineHeight: "16px", fontWeight: "500" }],
        meta: ["12px", { lineHeight: "16px" }],
        micro: ["11px", { lineHeight: "15px" }],
      },
      height: {
        topbar: "56px",
        toolbar: "48px",
        "row-compact": "36px",
        "row-comfy": "44px",
        "col-head": "40px",
        "ctl-sm": "24px",
        "ctl-md": "28px",
        "ctl-lg": "32px",
        "ctl-xl": "36px",
      },
      width: {
        rail: "64px",
        "rail-open": "232px",
      },
      ringColor: {
        focus: token("focus-ring"),
      },
      boxShadow: {
        card: "0 1px 2px rgb(16 24 40 / 0.04)",
        "card-hover": "0 4px 12px rgb(16 24 40 / 0.06)",
        pop: "0 8px 24px rgb(16 24 40 / 0.10)",
        overlay: "0 20px 48px rgb(11 13 18 / 0.18)",
      },
      keyframes: {
        sheen: {
          from: { backgroundPosition: "130% 0" },
          to: { backgroundPosition: "-70% 0" },
        },
        // `translate`, not `transform`, so a tilted card keeps its tilt.
        float: { "50%": { translate: "0 var(--float)" } },
        // A refused change shakes its row 4px once (Stitch 24 motion spec).
        shake: {
          "25%": { translate: "-4px 0" },
          "75%": { translate: "4px 0" },
        },
      },
      animation: {
        sheen: "sheen 1.2s linear infinite",
        float: "float 8s ease-in-out infinite",
        shake: "shake 0.3s ease-in-out 1",
      },
      fontFamily: {
        gsans: [
          "var(--font-gsans)",
          "var(--font-inter)",
          "-apple-system",
          "BlinkMacSystemFont",
          "sans-serif",
        ],
        sans: [
          "var(--font-inter)",
          "-apple-system",
          "BlinkMacSystemFont",
          '"SF Pro Text"',
          "Inter",
          "sans-serif",
        ],
        mono: [
          "var(--font-jetbrains-mono)",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
    },
  },
  plugins: [animatePlugin],
};

export default config;
