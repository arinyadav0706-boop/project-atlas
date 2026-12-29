# Icon map

The approved screens use Google's Material Symbols, and the screens ported
from Stitch draw them exactly: `<MaterialSymbol name={ms.<icon>} />`, with
`import * as ms from "@/shared/components/icons/material-symbols.generated"`.
Each icon is its own module, so a page ships only the icons its code names;
read `ms.<icon>` directly, never index `ms` or pass it around (PERF-18,
05_Performance "Icons, one module each"). New icons go through
`scripts/icons/build-material-symbols.py`.

Components not yet ported still use [lucide](https://lucide.dev) through
`lucide-react`. This page says which lucide icon stands for each thing, so
those modules make the same choice until they're ported.

**How to use it:** find the meaning, not the Material name. The screens
sometimes use one Material icon for two things, or two for one thing. If a
meaning is missing here, add a row in the same change that first uses it.

Rules for size, stroke and labels are in [DESIGN.md](../../DESIGN.md). An icon
with no text beside it needs an accessible name.

## Places

| Meaning | lucide | On the screens |
|---|---|---|
| Home | `House` | `home` |
| Projects | `FolderKanban` | `view_kanban`, `folder` |
| Issues | `CircleCheck` | `list_alt`, `task_alt` |
| Dashboards | `LayoutDashboard` | `dashboard`, `widgets`, `grid_view` |
| Timesheets | `Clock3` | `schedule` |
| My team | `Network` | `group`, `account_tree` |
| Workload | `GaugeCircle` | `speed`, `trending_up` |
| Inbox | `Inbox` | `mail`, `inbox` |
| Admin, settings | `Settings` | `settings` |
| Organization | `Building2` | `corporate_fare`, `apartment` |
| Developer | `Code2` | `code` |
| Roles and permissions | `ShieldCheck` | `shield`, `verified_user`, `admin_panel_settings` |
| Backlog | `Layers` | `layers` |
| Board | `Columns3` | `view_kanban` |
| Timeline | `ChartGantt` | `date_range` |
| Calendar | `CalendarDays` | `calendar_month`, `calendar_today` |
| Reports | `ChartLine` | `insights`, `analytics`, `show_chart`, `bar_chart` |

## Issues

| Meaning | lucide | On the screens |
|---|---|---|
| Epic | `Zap` | `bolt` |
| Story | `Bookmark` | `bookmark` |
| Task | `SquareCheck` | `check_box` |
| Bug | `Bug` | `bug_report` |
| Subtask | `CornerDownRight` | `subdirectory_arrow_right` |
| Priority: Highest | `ChevronsUp` | `keyboard_double_arrow_up` |
| Priority: High | `ChevronUp` | `keyboard_arrow_up` |
| Priority: Medium | `Equal` | `equal`, `drag_handle` |
| Priority: Low | `ChevronDown` | `keyboard_arrow_down` |
| Priority: Lowest | `ChevronsDown` | (not drawn) |
| Blocked | `Ban` | `block`, `link_off` |
| Linked issue | `Link2` | `link` |
| Due date | `Calendar` | `event`, `calendar_today` |
| Label | `Tag` | `label`, `tag` |
| Component | `Component` | `category`, `deployed_code` |
| Sprint | `IterationCw` | `sprint`, `autorenew` |
| Repeats | `Repeat` | `event_repeat` |
| Attachment | `Paperclip` | `attach_file` |
| Comment | `MessageSquare` | `chat_bubble` |
| Mention | `AtSign` | `alternate_email` |
| History | `History` | `history` |
| Time spent | `Timer` | `timer`, `timelapse` |
| Unassigned | `UserRound` in a dashed circle | `person_off` |

| Description | `FileText` | `description`, `notes`, `short_text` |
| Subtasks, checklist | `ListChecks` | `checklist` |

## People and work

| Meaning | lucide | On the screens |
|---|---|---|
| One person | `UserRound` | `person` |
| A team, several people | `Users` | `groups`, `group` |
| Client | `Briefcase` | `work_outline` |
| Deadline, reminder | `AlarmClock` | `alarm` |
| Waiting for review | `MessageSquareText` | `rate_review` |
| Feature flag | `Flag` | `flag` |

## Actions

| Meaning | lucide | On the screens |
|---|---|---|
| Create, add | `Plus` | `add`, `add_circle` |
| Search | `Search` | `search`, `manage_search` |
| Filter | `SlidersHorizontal` | `tune`, `filter_list`, `filter_alt`, `filter_alt_off` |
| More actions | `Ellipsis` | `more_horiz` |
| Edit | `Pencil` | `edit` |
| Delete | `Trash2` | `delete` |
| Close, clear, remove | `X` | `close` |
| Less, collapse | `Minus` | `remove` |
| Press Enter | `CornerDownLeft` | `keyboard_return` |
| Confirm | `Check` | `check`, `done` |
| Open a menu or section | `ChevronDown` | `expand_more`, `arrow_drop_down`, `arrow_drop_down_circle`, `arrow_right` |
| Close a section | `ChevronUp` | `expand_less` |
| Previous, next | `ChevronLeft`, `ChevronRight` | `chevron_left`, `chevron_right` |
| Back, go on ("View all") | `ArrowLeft`, `ArrowRight` | `arrow_back`, `arrow_forward` |
| Sorted up, sorted down | `ArrowUp`, `ArrowDown` | `arrow_upward`, `arrow_downward` |
| Drag | `GripVertical` | `drag_indicator` |
| Star | `Star` | `star` |
| Show as a list, as a grid | `List`, `LayoutGrid` | `list`, `grid_view` |
| Archive, restore | `Archive`, `ArchiveRestore` | (not drawn) |
| Pin | `Pin` | `push_pin` |
| Open in a new tab | `ExternalLink` | `open_in_new` |
| Move, change status | `ArrowLeftRight` | `swap_horiz` |
| Refresh | `RefreshCw` | `sync`, `cached` |
| Download | `Download` | `download` |
| Upload a photo | `Camera` | `image` |
| Show, hide | `Eye`, `EyeOff` | `visibility`, `visibility_off` |
| Bold, italic, code | `Bold`, `Italic`, `Code` | `format_bold`, `format_italic`, `code` |
| List | `List` | `format_list_bulleted`, `list` |

## States

| Meaning | lucide | On the screens |
|---|---|---|
| Done, success | `CircleCheck` | `check_circle` |
| Information | `Info` | `info` |
| Warning, overdue | `TriangleAlert` | `warning` |
| Error | `CircleAlert` | `error`, `error_outline` |
| Locked | `Lock` | `lock` |
| View only | `Eye` | `visibility` |
| Waiting | `Hourglass` | `hourglass_empty` |
| Notifications | `Bell` | `notifications` |
| Help | `CircleHelp` | `help_outline` |

## Code and integrations

| Meaning | lucide | On the screens |
|---|---|---|
| Commit | `GitCommitHorizontal` | `commit` |
| Branch | `GitBranch` | `fork_right`, `alt_route` |
| Merge or pull request | `GitPullRequest` | `merge`, `call_merge` |
| API token | `KeyRound` | `key` |
| Webhook | `Webhook` | `webhook` |
| Automation | `Workflow` | `bolt`, `settings_suggest` |

## Not carried over

The screens show a small picture for some projects (`attach_money`, `payments`,
`smartphone`, `palette`, `terminal`, `support_agent`, `design_services`, `receipt_long` and others). Projects have
no icon in the database, so the app shows the project key chip instead
(`ProjectKeyChip`).
