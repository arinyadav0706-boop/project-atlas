# 04 — Inbox / notifications · design brief
**Job:** triage everything that changed for me, fast. Read, open, mark read. Follows the Home v14 locked rules.

**Layout:**
- Rail shows Inbox active, with an unread badge of 4.
- **Header:** Inbox, "4 unread", underline tabs (All / Unread 4 / Mentions 2 / Assigned 3) and an outlined "Mark all as read".
- **Grid:**
  - **Left (span 2):** the Notifications card, grouped Today / Yesterday / Earlier this week.
  - **Right column:**
    - "Filter by project" card with checkbox rows, a coloured project tile and a count.
    - "By type" card with a tiny bar per type.
    - "Notification settings" card with toggles and a link.

**Rows:** 64 px each. A blue unread dot, a 32 px avatar with a small type badge (assigned blue, mention violet, status orange, comment cyan, unblocked green), the sentence (actor in bold, key in mono blue, status as a pill), the issue title in #5F6672 and the time on the right. Hovering a row shows "Mark read" and "Open". Read rows lose the dot and use a lighter weight.

**States:** a bell popover (400 px, the latest 6, "View all in Inbox") and an empty "You're all caught up" state.
