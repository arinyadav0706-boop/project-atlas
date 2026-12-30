// The canonical row shape behind `IssueListItemDto` — one select, every list
// surface (ADR-0018/0026).
//
// This exists because of a real defect. Board, Backlog and the Issues list each
// grew their own near-identical `cardSelect`. When classification chips were
// added they landed on two of the three, so the Issues list silently rendered
// issues with no labels, components or epic badge — and the Backlog's copy
// omitted the `deletedAt: null` guard the Board's had, so a soft-deleted label
// would still have shown as a chip there. Both are the same bug: N copies of
// one shape, updated N-1 times.
//
// Adding a field to a card is now one edit here plus one in `toIssueCardDto`,
// and every list surface gets it at once.
//
// Deliberately NOT used by Home: its widgets render a bare title + assignee, so
// paying for two extra joins per row there would buy nothing. If Home ever
// shows chips, it should adopt this rather than grow a fourth copy.
export const issueCardSelect = {
  id: true,
  projectId: true,
  key: true,
  type: true,
  title: true,
  // The CATEGORY (30_workflow BR-2) — what filters and reports reason about.
  status: true,
  // …and the project-defined status a human reads. Both, because the card
  // shows the name while the code branches on the category.
  statusId: true,
  workflowStatus: {
    select: { id: true, name: true, category: true, color: true, position: true, isDefault: true },
  },
  priority: true,
  storyPoints: true,
  dueDate: true,
  // The list's optional Start column (04_issues BR-20).
  startDate: true,
  // …and its optional Resolved column (BR-17).
  resolvedAt: true,
  updatedAt: true,
  version: true,
  assignee: { select: { id: true, name: true, avatarUrl: true } },
  // Parent epic: the card badge, and the backlog's group-by-epic key (ADR-0026).
  epicId: true,
  epic: { select: { id: true, key: true, title: true } },
  // Subtask parent (ADR-0045 §6). The board and the cross-project list show
  // subtasks alongside standalone issues, and a subtask card without its
  // parent's key is an orphan sentence — "Write the tests", for what?
  parentId: true,
  parent: { select: { id: true, key: true } },
  // For "2 of 5 done". The rows rather than two counts: Prisma can count a
  // relation once per query, and this is one indexed read for the whole page.
  subtasks: { where: { deletedAt: null }, select: { status: true } },
  // Checklist "3/7" (ADR-0094 §8). Booleans, not two counts, for the same
  // reason as subtasks; at most 100 per issue (41_checklists BR-3).
  checklistItems: { where: { deletedAt: null }, select: { done: true } },
  // Open blockers (ADR-0046). A filtered relation count, not a column on
  // Issue: "blocked" is a question asked of the link table, and a cached flag
  // would go stale the moment a blocker closed. One grouped sub-query per
  // page, over an indexed FK.
  _count: {
    select: {
      linksIn: {
        where: { type: "BLOCKS", source: { deletedAt: null, status: { not: "DONE" } } },
      },
    },
  },
  // Classification chips (ADR-0018). The `deletedAt` guards are load-bearing —
  // a soft-deleted label must stop appearing on cards, not linger because the
  // join row survived.
  labels: {
    where: { label: { deletedAt: null } },
    select: { label: { select: { id: true, name: true, color: true } } },
  },
  components: {
    where: { component: { deletedAt: null } },
    select: { component: { select: { id: true, name: true } } },
  },
} as const;
