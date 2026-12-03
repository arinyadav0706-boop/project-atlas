# Screen 05 — Projects list + Create project (brief)

Route `/projects`. Source of truth for data: `docs/02_Modules/03_projects.md`,
`src/features/projects/validation/project.schemas.ts`. Nothing invented.

## What the data really has
- Project: key (2–10, `^[A-Z][A-Z0-9]{1,9}$`, immutable), name (1–100), description (≤2000),
  status ACTIVE | ARCHIVED, members with role LEAD | MEMBER | VIEWER, star (per user).
- Create takes ONLY key, name, description. Creator becomes LEAD. No colour, no lead picker, no visibility setting.
- Everyone can view every ACTIVE project; membership = edit rights.
- Delete is soft; archived = read-only.

## Design opinion
- Same shell as Home v14 (64px rail with Projects active, compact search right, +Create, bell, avatar).
- White page, 14px-radius white cards, locked text colours, Eagle Blue only for actions.
- Project identity = 32px rounded-square key chip; its colour is derived from the key using the chart palette
  order (#2F7EDA, #F76707, #7950F2, #40C057, #E64980, #15AABF) as a 12% tint + strong text. Presentation only.
- Header: "Projects" + "9 projects · 4 starred"; right: filter pill, Active | Archived segmented, grid/list toggle, gradient "+ New project".
- Row 1 "Starred" (title + ⋯): 4 equal cards, each: key chip, name, golden star, 2-line description, your role pill,
  open/in-progress/done counts as a thin stacked bar (palette), active sprint name + % bar, member avatar stack.
- Row 2 "All projects" table card (title + ⋯, count): Key chip, Name + description (1 line), Lead avatar, Members stack,
  Open issues, Active sprint + progress, Your role pill, Status pill (Active green / Archived gray), star, ⋯ (Settings, Archive).
  44px rows, no left accent bars, hover #F8F9FA.
- One fixed grid, no side rails, full height.

## States (artboards)
- 05b Create project dialog (560px, radius 16, scrim over 05): Name, Key (auto from name, JetBrains Mono, editable,
  helper "Used in issue keys like ENG-42. Can't be changed later."), Description (optional), note "You'll be the project lead.",
  Cancel + "Create project". Inline error on key: "ENG is already used by another project".
- 05c Empty: "No projects yet" + illustration in blue tint + "Create project".
