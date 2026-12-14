# UI Specification

| Doc | Purpose |
|---|---|
| [01_UI_Design_Principles.md](01_UI_Design_Principles.md) | Visual/interaction direction: Apple-inspired polish, light-theme-first, motion, reversibility as a UX pattern |
| [02_Screens_and_Information_Architecture.md](02_Screens_and_Information_Architecture.md) | App shell, screen inventory, core interaction patterns, shadcn/ui component mapping, theming tokens |

Per-screen interaction detail for each module lives in that module's
`docs/02_Modules/<module>.md §UI`, referencing this shared IA rather than
repeating it.
| `03_Data_Visualisation.md` | The chart standard: the in-house SVG chart kit, rules (absolute scale, nothing tooltip-only, never colour alone), per-chart specs, colour semantics. |
| [08_Implementation_Plan.md](08_Implementation_Plan.md) | Plan for building the 28 approved Stitch screens: bug fixes first, shared base, module order, API additions, the Work flow (Sankey) report. Decisions made 2026-12-14; not started. |
