// Pure, deterministic generator for the VERUS demo company (ADR-0033). Produces
// an in-memory dataset of Prisma createMany inputs — NO database access — so it
// can be unit-tested / dry-run and re-run to the exact same company.
//
// Rank imported by relative path (not the "@/" alias) so it resolves under tsx
// without tsconfig-paths.
import type { Prisma } from "@prisma/client";
import type {
  StatusCategory,
  IssueType,
  IssuePriority,
  SprintStatus,
  ProjectRole,
  OrgRole,
} from "@prisma/client";
import { ranksBetween } from "../../src/shared/lib/rank";
import { DEFAULT_STATUSES } from "../../src/features/workflow/lib/defaults";
import { Prng } from "./prng";
import {
  ORG_ID,
  ORG_NAME,
  ORG_DOMAIN,
  GOOGLE_ADMIN,
  CREDENTIALS_ADMIN,
  TOTAL_USERS,
  EXTRA_ADMINS,
  NOW,
  TEAMS,
  PROJECTS,
  FIRST_NAMES,
  LAST_NAMES,
  VERBS,
  NOUNS,
  ROLES,
  CONTEXTS,
  BUG_PROBLEMS,
  TASK_TEMPLATES,
  DESCRIPTIONS,
  COMMENTS,
  LABELS,
  type ProjectSpec,
} from "./data";

export const GOOGLE_ADMIN_ID = "verus-admin-google";
export const CREDS_ADMIN_ID = "verus-admin-creds";
const SEED = 0x5eed_1234;
const DAY = 86_400_000;


export type VerusWorkLog = Omit<
  Prisma.WorkLogCreateManyInput,
  "organizationId" | "timesheetId" | "timesheetRowId"
> & { issueId: string };

export interface AdminSeed {
  id: string;
  email: string;
  name: string;
  credentials: boolean; // true → password login, false → SSO only
}

export interface VerusDataset {
  org: Prisma.OrganizationCreateManyInput;
  admins: AdminSeed[];
  cast: Prisma.UserCreateManyInput[];
  teams: Prisma.TeamCreateManyInput[];
  memberships: Prisma.TeamMembershipCreateManyInput[];
  projects: Prisma.ProjectCreateManyInput[];
  workflowStatuses: Prisma.WorkflowStatusCreateManyInput[];
  projectMembers: Prisma.ProjectMemberCreateManyInput[];
  components: Prisma.ComponentCreateManyInput[];
  labels: Prisma.LabelCreateManyInput[];
  sprints: Prisma.SprintCreateManyInput[];
  epics: Prisma.IssueCreateManyInput[];
  issues: Prisma.IssueCreateManyInput[];
  issueComponents: Prisma.IssueComponentCreateManyInput[];
  issueLabels: Prisma.IssueLabelCreateManyInput[];
  comments: Prisma.CommentCreateManyInput[];
  commentMentions: Prisma.CommentMentionCreateManyInput[];
  // The seed places each log into its owner's weekly timesheet (ADR-0059)
  // after ids are remapped, so the generator leaves those links out.
  workLogs: VerusWorkLog[];
  auditLogs: Prisma.AuditLogCreateManyInput[];
  recentItems: Prisma.RecentItemCreateManyInput[];
  favorites: Prisma.FavoriteCreateManyInput[];
  stats: Record<string, number>;
}

const STATUS_WEIGHTS: ReadonlyArray<readonly [StatusCategory, number]> = [
  ["DONE", 45],
  ["TODO", 30],
  ["IN_PROGRESS", 15],
  ["IN_REVIEW", 10],
];
const PRIORITY_WEIGHTS: ReadonlyArray<readonly [IssuePriority, number]> = [
  ["LOWEST", 6],
  ["LOW", 20],
  ["MEDIUM", 44],
  ["HIGH", 22],
  ["HIGHEST", 8],
];
const NON_EPIC_TYPE_WEIGHTS: ReadonlyArray<readonly [Exclude<IssueType, "EPIC">, number]> = [
  ["STORY", 42],
  ["TASK", 36],
  ["BUG", 22],
];
// A sprint is one team's two weeks — not a slice of the whole project.
//
// Membership used to be a flat per-issue probability over the project's entire
// pool (85% of everything in flight), which put 1,229 issues in a 14-day
// sprint. Nobody chose 1,229; it fell out of percentages applied to 3,600
// issues. Target a real sprint instead and derive the probability from the
// expected pool size, so membership still spreads across the whole key range
// rather than filling greedily from the lowest keys.
const SPRINT_SIZE_MIN = 42;
const SPRINT_SIZE_MAX = 58;
// Belt-and-braces ceiling. The derived probabilities land near the target on
// average, but a run that drifts high must still not produce a 300-issue
// sprint, because that is the failure this exists to prevent.
const SPRINT_HARD_CAP = SPRINT_SIZE_MAX + 12;
// What a sprint looks like halfway through: some shipped, some in flight, some
// not started. The old model sent every TODO to a *planned* sprint, so the
// active sprint had no To Do column at all — visibly wrong on the backlog.
const ACTIVE_MIX = { done: 0.4, inFlight: 0.3, todo: 0.3 } as const;

const STORY_POINTS = [1, 2, 3, 5, 8, 13] as const;
const ESTIMATE_MINUTES = [30, 60, 90, 120, 180, 240, 360, 480, 720] as const;
const SPRINT_GOALS = [
  "Ship the release candidate", "Burn down the bug backlog", "Close out the epic",
  "Hit the performance budget", "Stabilise the new API", "Improve onboarding conversion",
];

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const pad = (n: number, w = 3): string => String(n).padStart(w, "0");

// Multiplier on a label's base weight for a given issue type. Without it every
// label sprays evenly across the backlog and a filter like `regression` returns
// a set with no character — half of it stories. Anything not listed keeps its
// base rate (1).
const LABEL_AFFINITY: Readonly<Record<string, Partial<Record<Exclude<IssueType, "EPIC">, number>>>> = {
  regression: { BUG: 3, STORY: 0.1, TASK: 0.2 },
  "flaky-test": { BUG: 2.5, TASK: 1.2, STORY: 0.1 },
  "customer-reported": { BUG: 2.5, STORY: 0.6, TASK: 0.3 },
  "needs-design": { STORY: 2.5, BUG: 0.3, TASK: 0.4 },
  "tech-debt": { TASK: 2.2, STORY: 0.5 },
  documentation: { TASK: 2, BUG: 0.3 },
};

function labelAffinity(name: string, type: Exclude<IssueType, "EPIC">): number {
  return LABEL_AFFINITY[name]?.[type] ?? 1;
}

// Epics carry curated per-project names (see ProjectSpec.epics); everything else
// is composed from the word banks, with a context clause on roughly half of them
// so the cross-product stays far larger than the issue count.
function issueTitle(rng: Prng, type: Exclude<IssueType, "EPIC">): string {
  const noun = rng.pick(NOUNS);
  const base =
    type === "STORY"
      ? `As a ${rng.pick(ROLES)}, I can ${rng.pick(VERBS)} the ${noun}`
      : type === "TASK"
        ? rng.pick(TASK_TEMPLATES).replace("{noun}", noun)
        : `${cap(noun)} ${rng.pick(BUG_PROBLEMS)}`;
  return rng.bool(0.5) ? `${base} ${rng.pick(CONTEXTS)}` : base;
}

export function generateVerus(): VerusDataset {
  const rng = new Prng(SEED);
  const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);
  const daysFromNow = (n: number) => new Date(NOW.getTime() + n * DAY);

  const org: Prisma.OrganizationCreateManyInput = {
    id: ORG_ID,
    name: ORG_NAME,
    domain: ORG_DOMAIN,
    createdAt: daysAgo(365),
  };

  // ---- People ----
  const admins: AdminSeed[] = [
    { id: GOOGLE_ADMIN_ID, ...GOOGLE_ADMIN, credentials: false },
    { id: CREDS_ADMIN_ID, ...CREDENTIALS_ADMIN, credentials: true },
  ];

  const castCount = TOTAL_USERS - admins.length;
  const cast: Prisma.UserCreateManyInput[] = [];
  const usedEmails = new Set<string>([GOOGLE_ADMIN.email, CREDENTIALS_ADMIN.email]);
  const allUserIds: string[] = [...admins.map((a) => a.id)];

  for (let i = 0; i < castCount; i++) {
    const first = rng.pick(FIRST_NAMES);
    const last = rng.pick(LAST_NAMES);
    let email = `${first}.${last}@${ORG_DOMAIN}`.toLowerCase();
    let n = 2;
    while (usedEmails.has(email)) email = `${first}.${last}${n++}@${ORG_DOMAIN}`.toLowerCase();
    usedEmails.add(email);
    const id = `verus-u-${pad(i)}`;
    const orgRole: OrgRole = i < EXTRA_ADMINS ? "ADMIN" : "MEMBER";
    cast.push({
      id,
      organizationId: ORG_ID,
      email,
      name: `${first} ${last}`,
      orgRole,
      createdAt: daysAgo(rng.int(200, 360)),
      createdBy: GOOGLE_ADMIN_ID,
    });
    allUserIds.push(id);
  }

  // Display names for mention tokens: the token stores the id, but it also
  // carries the name as written, which is what the renderer shows.
  const userNameById = new Map<string, string>(
    [...admins, ...cast].map((u) => [u.id as string, (u.name as string) ?? "Teammate"]),
  );

  // ---- Teams (people axis) ----
  // Managers: the two owner accounts run the two biggest branches so "My Team"
  // is rich when logged in as either; the rest go to senior cast members.
  const managerPool = rng.shuffle(cast.slice(0, 24).map((u) => u.id!));
  let mgrCursor = 0;
  const nextManager = () => managerPool[mgrCursor++ % managerPool.length]!;
  const managerByTeam: Record<string, string> = {
    eng: CREDS_ADMIN_ID, // alumni admin manages all of Engineering (deepest tree)
    pd: GOOGLE_ADMIN_ID, // google admin manages Product & Design
  };

  const teams: Prisma.TeamCreateManyInput[] = TEAMS.map((t) => ({
    id: `verus-team-${t.key}`,
    organizationId: ORG_ID,
    name: t.name,
    parentTeamId: t.parentKey ? `verus-team-${t.parentKey}` : null,
    managerId: managerByTeam[t.key] ?? nextManager(),
    createdAt: daysAgo(rng.int(150, 340)),
    createdBy: GOOGLE_ADMIN_ID,
  }));

  // ---- Team memberships: every user in exactly one team (unique userId). ----
  const teamWeights: ReadonlyArray<readonly [string, number]> = TEAMS.map(
    (t) => [`verus-team-${t.key}`, t.weight] as const,
  );
  const memberships: Prisma.TeamMembershipCreateManyInput[] = allUserIds.map((userId, i) => ({
    id: `verus-tm-${pad(i, 4)}`,
    teamId: rng.weighted(teamWeights),
    userId,
    createdBy: GOOGLE_ADMIN_ID,
    createdAt: daysAgo(rng.int(120, 320)),
  }));

  // ---- Labels (org-scoped, so they live outside the project loop) ----
  // Components are per-project and get created inside it; labels are shared by
  // the whole org (ADR-0018 §2), which is exactly the distinction the demo
  // should make visible — the same `regression` chip on a VMOB card and an OPS
  // card is the same label row.
  const labels: Prisma.LabelCreateManyInput[] = LABELS.map((spec, i) => ({
    id: `verus-label-${pad(i)}`,
    organizationId: ORG_ID,
    name: spec.name,
    color: spec.color,
    createdAt: daysAgo(rng.int(240, 320)),
    createdBy: GOOGLE_ADMIN_ID,
  }));

  // ---- Projects, members, components, sprints ----
  const projects: Prisma.ProjectCreateManyInput[] = [];
  const workflowStatuses: Prisma.WorkflowStatusCreateManyInput[] = [];
  const projectMembers: Prisma.ProjectMemberCreateManyInput[] = [];
  const components: Prisma.ComponentCreateManyInput[] = [];
  const sprints: Prisma.SprintCreateManyInput[] = [];
  const allIssues: Prisma.IssueCreateManyInput[] = [];
  const issueComponents: Prisma.IssueComponentCreateManyInput[] = [];
  const issueLabels: Prisma.IssueLabelCreateManyInput[] = [];
  const comments: Prisma.CommentCreateManyInput[] = [];
  const commentMentions: Prisma.CommentMentionCreateManyInput[] = [];
  const workLogs: VerusWorkLog[] = [];
  const auditLogs: Prisma.AuditLogCreateManyInput[] = [];

  let commentCounter = 0;
  let mentionCounter = 0;
  let workLogCounter = 0;
  let auditCounter = 0;
  let icCounter = 0;
  let ilCounter = 0;
  const memberSizeByKey: Record<string, number> = { VWP: 70, VMOB: 45, VDP: 45, OPS: 40 };
  // The shape IssueService writes. Seeding the older one is how both reports
  // ignored real history while every demo chart looked right (UI-28).
  const statusSnapshot = (category: StatusCategory) => ({
    status: DEFAULT_STATUSES.find((s) => s.category === category)!.name,
    category,
  });
  const AUDIT_CAP = 3600; // bound the transition history we synthesise

  for (const spec of PROJECTS) {
    const projectId = `verus-proj-${spec.key}`;
    // Every project gets the four seeded statuses, exactly as
    // `ProjectRepository.createWithLead` does for a real one (30_workflow BR-7).
    // Deterministic ids so a re-seed is idempotent and an issue can reference
    // its status without a lookup.
    const statusIdFor = (category: StatusCategory) =>
      `verus-status-${spec.key}-${category}`;
    for (const seed of DEFAULT_STATUSES) {
      workflowStatuses.push({
        id: statusIdFor(seed.category),
        organizationId: ORG_ID,
        projectId,
        name: seed.name,
        category: seed.category,
        color: seed.color,
        position: seed.position,
        isDefault: seed.isDefault,
        createdBy: GOOGLE_ADMIN_ID,
      });
    }
    projects.push({
      id: projectId,
      organizationId: ORG_ID,
      key: spec.key,
      name: spec.name,
      description: spec.description,
      status: "ACTIVE",
      issueKeyCounter: spec.issueCount,
      createdAt: daysAgo(rng.int(300, 360)),
      createdBy: GOOGLE_ADMIN_ID,
    });

    // Members: both owner accounts LEAD on VWP; a realistic role mix elsewhere.
    const memberIds = rng.sample(allUserIds, memberSizeByKey[spec.key] ?? 40);
    for (const forced of [GOOGLE_ADMIN_ID, CREDS_ADMIN_ID]) {
      if (!memberIds.includes(forced)) memberIds.push(forced);
    }
    memberIds.forEach((userId, i) => {
      let role: ProjectRole = rng.weighted<ProjectRole>([
        ["LEAD", 10],
        ["MEMBER", 75],
        ["VIEWER", 15],
      ]);
      if (spec.key === "VWP" && (userId === GOOGLE_ADMIN_ID || userId === CREDS_ADMIN_ID)) {
        role = "LEAD";
      }
      projectMembers.push({
        id: `verus-pm-${spec.key}-${pad(i)}`,
        projectId,
        userId,
        role,
        createdAt: daysAgo(rng.int(150, 300)),
        createdBy: GOOGLE_ADMIN_ID,
      });
    });

    // Components.
    const componentIds: string[] = spec.components.map((name, i) => {
      const id = `verus-comp-${spec.key}-${i}`;
      components.push({
        id,
        projectId,
        name,
        leadId: rng.bool(0.7) ? rng.pick(memberIds) : null,
        createdAt: daysAgo(rng.int(200, 300)),
        createdBy: GOOGLE_ADMIN_ID,
      });
      return id;
    });

    // Sprints (scrum only).
    const completedSprintIds: string[] = [];
    const plannedSprintIds: string[] = [];
    let activeSprintId: string | null = null;
    let sprintNo = 0;
    // Sprint windows, so a DONE issue's transition can be placed INSIDE the
    // sprint that owns it. Without this the synthesised completion date came
    // from the issue's own createdAt and scattered across ~200 days, so almost
    // nothing landed inside any 14-day sprint and every burndown drew flat.
    const sprintWindows: Record<string, { start: Date; end: Date }> = {};
    const addSprint = (status: SprintStatus, start: Date, end: Date) => {
      sprintNo += 1;
      const id = `verus-sprint-${spec.key}-${sprintNo}`;
      sprintWindows[id] = { start, end };
      sprints.push({
        id,
        projectId,
        name: `${spec.key} Sprint ${sprintNo}`,
        goal: rng.pick(SPRINT_GOALS),
        status,
        startDate: start,
        endDate: end,
        position: sprintNo,
        createdAt: start,
        createdBy: GOOGLE_ADMIN_ID,
      });
      return id;
    };
    // Oldest → newest completed, back-to-back ending just before the active one.
    for (let k = spec.completedSprints; k >= 1; k--) {
      const end = daysAgo(8 + (k - 1) * 14);
      completedSprintIds.push(addSprint("COMPLETED", daysAgo(8 + (k - 1) * 14 + 14), end));
    }
    if (spec.activeSprints > 0) activeSprintId = addSprint("ACTIVE", daysAgo(7), daysFromNow(7));
    for (let k = 0; k < spec.plannedSprints; k++) {
      const start = daysFromNow(8 + k * 14);
      plannedSprintIds.push(addSprint("PLANNED", start, daysFromNow(8 + k * 14 + 14)));
    }

    // ---- Issues ----
    const epicCount = spec.epics.length;
    const projectEpicIds: string[] = [];
    let keyNo = 0;

    // Turn "a sprint holds ~50 issues" into a per-issue probability, using the
    // pool each status is expected to produce (STATUS_WEIGHTS, as a percentage
    // of the non-epic issues in this project).
    const nonEpicCount = Math.max(spec.issueCount - epicCount, 1);
    const expectedFor = (weightPct: number) => Math.max((nonEpicCount * weightPct) / 100, 1);
    const expDone = expectedFor(45);
    const expInFlight = expectedFor(25); // IN_PROGRESS + IN_REVIEW
    const expTodo = expectedFor(30);
    const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);

    const activeSize = rng.int(SPRINT_SIZE_MIN, SPRINT_SIZE_MAX);
    const pActiveDone = clamp01((activeSize * ACTIVE_MIX.done) / expDone);
    const pActiveInFlight = clamp01((activeSize * ACTIVE_MIX.inFlight) / expInFlight);
    const pActiveTodo = clamp01((activeSize * ACTIVE_MIX.todo) / expTodo);
    const pCompletedDone = clamp01(
      (rng.int(SPRINT_SIZE_MIN, SPRINT_SIZE_MAX) * completedSprintIds.length) / expDone,
    );
    const pPlannedTodo = clamp01(
      (rng.int(SPRINT_SIZE_MIN, SPRINT_SIZE_MAX) * plannedSprintIds.length) / expTodo,
    );

    // Hard ceiling per sprint; returns null once a sprint is full so the issue
    // simply stays out rather than silently overfilling it.
    const sprintFill = new Map<string, number>();
    const take = (sprintId: string | null): string | null => {
      if (!sprintId) return null;
      const filled = sprintFill.get(sprintId) ?? 0;
      if (filled >= SPRINT_HARD_CAP) return null;
      sprintFill.set(sprintId, filled + 1);
      return sprintId;
    };

    const pushIssue = (input: Omit<Prisma.IssueCreateManyInput, "rank"> & { rank?: string }) => {
      allIssues.push({ ...input, rank: "" }); // rank filled after grouping
    };

    // Epics first (so children can reference them; also FK-safe on insert).
    for (let i = 0; i < epicCount; i++) {
      keyNo += 1;
      const key = `${spec.key}-${keyNo}`;
      const id = `verus-issue-${key}`;
      projectEpicIds.push(id);
      const reporterId = rng.pick(memberIds);
      // Drawn ONCE: the id and the cached category must describe the same
      // status, which two separate draws would not guarantee (BR-2).
      const epicStatus = rng.weighted(STATUS_WEIGHTS);
      pushIssue({
        id,
        projectId,
        key,
        statusId: statusIdFor(epicStatus),
        type: "EPIC",
        title: spec.epics[i]!,
        description: rng.pick(DESCRIPTIONS) || null,
        status: epicStatus,
        priority: rng.weighted(PRIORITY_WEIGHTS),
        assigneeId: rng.bool(0.8) ? rng.pick(memberIds) : null,
        reporterId,
        sprintId: null,
        epicId: null,
        createdAt: daysAgo(rng.int(150, 340)),
        createdBy: reporterId,
      });
    }

    // The rest.
    for (let i = epicCount; i < spec.issueCount; i++) {
      keyNo += 1;
      const key = `${spec.key}-${keyNo}`;
      const id = `verus-issue-${key}`;
      const type = rng.weighted(NON_EPIC_TYPE_WEIGHTS);
      const status = rng.weighted(STATUS_WEIGHTS);
      const reporterId = rng.pick(memberIds);
      // Bias assignment toward the owner accounts a little so their Home/board
      // are populated; otherwise a random member, 85% assigned.
      let assigneeId: string | null = null;
      if (rng.bool(0.85)) {
        assigneeId = rng.bool(0.06)
          ? rng.pick([GOOGLE_ADMIN_ID, CREDS_ADMIN_ID])
          : rng.pick(memberIds);
      }

      // Sprint assignment by shape + status, bounded to a realistic sprint.
      //
      // Most issues land in no sprint at all, which is correct: the dataset
      // spans ~200 days but only models a handful of 14-day sprints, so older
      // work legitimately predates every sprint we generate.
      let sprintId: string | null = null;
      if (spec.shape === "scrum") {
        if (status === "DONE") {
          // Finished work inside the running sprint is what gives its burndown
          // something to burn down.
          sprintId = rng.bool(pActiveDone)
            ? take(activeSprintId)
            : completedSprintIds.length > 0 && rng.bool(pCompletedDone)
              ? take(rng.pick(completedSprintIds))
              : null;
        } else if (status === "IN_PROGRESS" || status === "IN_REVIEW") {
          sprintId = rng.bool(pActiveInFlight) ? take(activeSprintId) : null;
        } else {
          sprintId = rng.bool(pActiveTodo)
            ? take(activeSprintId)
            : plannedSprintIds.length > 0 && rng.bool(pPlannedTodo)
              ? take(rng.pick(plannedSprintIds))
              : null;
        }
      }

      const sized = sprintId
        ? rng.bool(0.92)
        : (type === "STORY" || type === "TASK") && rng.bool(0.6);

      const createdAt = daysAgo(rng.int(1, 200));
      // Due dates: some future, some overdue (only meaningful when not DONE).
      let dueDate: Date | null = null;
      let startDate: Date | null = null;
      if (rng.bool(0.3)) {
        dueDate = rng.bool(0.4) ? daysAgo(rng.int(1, 30)) : daysFromNow(rng.int(1, 45));
        // Roughly two thirds of dated work also carries a planned start
        // (ADR-0047 §1). Without this every Timeline bar is a one-day sliver:
        // technically correct — a due date alone IS one day (BR-3) — but a
        // chart of 200 identical ticks demonstrates nothing, and the seed
        // exists to make the app demonstrable (ADR-0033).
        //
        // Span scales with size so the picture has rhythm: a 1-point chore is
        // a couple of days, a 13-point story runs a fortnight.
        if (rng.bool(0.65)) {
          const points = sized ? rng.pick(STORY_POINTS) : 3;
          const span = Math.max(1, Math.min(21, Math.round(points * 1.5) + rng.int(0, 3)));
          startDate = new Date(dueDate.getTime() - span * 86_400_000);
        }
      }

      pushIssue({
        id,
        projectId,
        key,
        statusId: statusIdFor(status),
        type,
        title: issueTitle(rng, type),
        description: rng.pick(DESCRIPTIONS) || null,
        status,
        priority: rng.weighted(PRIORITY_WEIGHTS),
        assigneeId,
        reporterId,
        sprintId,
        epicId: rng.bool(0.7) && projectEpicIds.length > 0 ? rng.pick(projectEpicIds) : null,
        // Anything committed to a sprint gets sized. A sprint where half the
        // issues carry no estimate makes the points burndown unreadable — the
        // line becomes a floor rather than a measurement, which is what the
        // chart was reduced to apologising for. Outside a sprint, sizing stays
        // patchy, which is true to life.
        storyPoints: sized ? rng.pick(STORY_POINTS) : null,
        estimateMinutes: rng.bool(0.4) ? rng.pick(ESTIMATE_MINUTES) : null,
        dueDate,
        startDate,
        createdAt,
        createdBy: reporterId,
      });

      const issueRef = { id, projectId, status, createdAt, assigneeId, reporterId, key };

      // Components: 0–2 per issue.
      const compsForIssue = rng.sample(componentIds, rng.weighted([[0, 2], [1, 5], [2, 3]]));
      for (const componentId of compsForIssue) {
        issueComponents.push({
          issueId: id,
          componentId,
          createdAt,
          createdBy: reporterId,
        });
        icCounter += 1;
      }

      // Labels: an independent roll per label rather than "pick N of them", so
      // the count per issue falls out of the weights instead of being imposed.
      // With this pool that leaves ~⅓ of issues unlabelled, most of the rest on
      // one or two, and a thin tail carrying enough to exercise the chip
      // overflow (`+N`) and a multi-label filter.
      LABELS.forEach((spec, li) => {
        if (!rng.bool((spec.weight / 100) * labelAffinity(spec.name, type))) return;
        issueLabels.push({
          issueId: id,
          labelId: `verus-label-${pad(li)}`,
          createdAt,
          createdBy: reporterId,
        });
        ilCounter += 1;
      });

      // Comments: ~35% of issues, 1–4 roots each, some with reply threads and
      // @mentions (ADR-0038).
      //
      // Generated because a module is not done until the seed exercises it
      // (ADR-0033 r1) — mentions and threading would otherwise have shipped
      // with nothing but fixtures behind them, exactly as labels did. The
      // thread-overflow page in particular is unreachable in a demo unless
      // some root actually carries more replies than the preview shows.
      if (rng.bool(0.35)) {
        const rootCount = rng.int(1, 4);
        for (let c = 0; c < rootCount; c++) {
          const at = new Date(
            createdAt.getTime() + rng.int(1, Math.max(1, Math.floor((NOW.getTime() - createdAt.getTime()) / DAY))) * DAY,
          );
          const rootId = `verus-cmt-${pad(commentCounter++, 6)}`;
          const rootAt = at > NOW ? NOW : at;

          // A quarter of comments name someone; 1–3 people, drawn from the
          // issue's own cast so a mention reads plausibly.
          const mentioned = rng.bool(0.25)
            ? [...new Set(Array.from({ length: rng.int(1, 3) }, () => rng.pick(memberIds)))]
            : [];
          const mentionText = mentioned
            .map((uid) => `@[${userNameById.get(uid) ?? "Teammate"}](user:${uid})`)
            .join(" ");

          comments.push({
            id: rootId,
            issueId: id,
            authorId: rng.pick(memberIds),
            body: mentionText ? `${mentionText} ${rng.pick(COMMENTS)}` : rng.pick(COMMENTS),
            bodyFormat: "MARKDOWN",
            editedAt: rng.bool(0.1) ? rootAt : null,
            createdAt: rootAt,
            createdBy: reporterId,
          });
          for (const uid of mentioned) {
            commentMentions.push({
              id: `verus-cmtm-${pad(mentionCounter++, 6)}`,
              commentId: rootId,
              userId: uid,
              createdAt: rootAt,
              createdBy: reporterId,
            });
          }

          // Threads: 30% of roots get replies. Most are short, but 1 in 5 runs
          // past the 3-reply preview so "View all N replies" is reachable on
          // real data rather than only in a test.
          if (rng.bool(0.3)) {
            const replyCount = rng.bool(0.2) ? rng.int(4, 11) : rng.int(1, 3);
            for (let r = 0; r < replyCount; r++) {
              const replyAt = new Date(
                Math.min(rootAt.getTime() + (r + 1) * rng.int(1, 8) * 3_600_000, NOW.getTime()),
              );
              comments.push({
                id: `verus-cmt-${pad(commentCounter++, 6)}`,
                issueId: id,
                parentCommentId: rootId,
                authorId: rng.pick(memberIds),
                body: rng.pick(COMMENTS),
                bodyFormat: "MARKDOWN",
                createdAt: replyAt,
                createdBy: reporterId,
              });
            }
          }
        }
      }

      // Work logs on issues that have seen activity.
      if ((status === "IN_PROGRESS" || status === "IN_REVIEW" || status === "DONE") && rng.bool(0.55)) {
        const count = rng.int(1, 3);
        for (let w = 0; w < count; w++) {
          workLogs.push({
            id: `verus-wl-${pad(workLogCounter++, 6)}`,
            issueId: id,
            userId: assigneeId ?? rng.pick(memberIds),
            minutes: rng.pick([15, 30, 45, 60, 90, 120, 180, 240]),
            workDate: daysAgo(rng.int(0, 60)),
            note: rng.bool(0.4) ? rng.pick(COMMENTS) : null,
            createdBy: assigneeId ?? reporterId,
          });
        }
      }

      // Status history for DONE issues — feeds cycle time AND burndown.
      // A DONE issue that sits in a sprint ALWAYS gets history regardless of
      // the cap: those are precisely the rows the reports replay, and starving
      // them is what made every burndown flat. The cap still bounds the
      // unsprinted long tail, which no report reads day by day.
      const window = sprintId ? sprintWindows[sprintId] : undefined;
      if (status === "DONE" && (window || auditCounter < AUDIT_CAP)) {
        const actor = issueRef.assigneeId ?? reporterId;
        let clampedStarted: Date;
        let clampedDone: Date;

        if (window) {
          // Finish somewhere inside the sprint's own window (and never in the
          // future), so the curve actually descends across those days.
          const from = window.start.getTime();
          const to = Math.min(window.end.getTime(), NOW.getTime());
          const span = Math.max(1, Math.round((to - from) / DAY));
          clampedDone = new Date(from + rng.int(1, span) * DAY);
          if (clampedDone.getTime() > to) clampedDone = new Date(to);
          // Started a little before it finished, never before the issue existed.
          const startedAt = Math.max(
            createdAt.getTime(),
            clampedDone.getTime() - rng.int(1, 6) * DAY,
          );
          clampedStarted = new Date(Math.min(startedAt, clampedDone.getTime() - 1));
        } else {
          const started = new Date(createdAt.getTime() + rng.int(1, 10) * DAY);
          const done = new Date(started.getTime() + rng.int(1, 20) * DAY);
          clampedStarted = started > NOW ? daysAgo(20) : started;
          clampedDone = done > NOW ? daysAgo(2) : done;
        }
        auditLogs.push({
          id: `verus-audit-${pad(auditCounter++, 6)}`,
          organizationId: ORG_ID,
          actorId: actor,
          action: "ISSUE_STATUS_CHANGED",
          entityType: "Issue",
          entityId: id,
          beforeData: statusSnapshot("TODO"),
          afterData: statusSnapshot("IN_PROGRESS"),
          createdAt: clampedStarted,
        });
        auditLogs.push({
          id: `verus-audit-${pad(auditCounter++, 6)}`,
          organizationId: ORG_ID,
          actorId: actor,
          action: "ISSUE_STATUS_CHANGED",
          entityType: "Issue",
          entityId: id,
          beforeData: statusSnapshot("IN_PROGRESS"),
          afterData: statusSnapshot("DONE"),
          createdAt: clampedDone,
        });
      }
    }
  }

  // ---- Assign ranks per (projectId, status) column (unique by construction). ----
  const byColumn = new Map<string, Prisma.IssueCreateManyInput[]>();
  for (const issue of allIssues) {
    const k = `${issue.projectId}::${issue.status ?? "TODO"}`;
    const bucket = byColumn.get(k);
    if (bucket) bucket.push(issue);
    else byColumn.set(k, [issue]);
  }
  for (const bucket of byColumn.values()) {
    const keys = ranksBetween(null, null, bucket.length);
    bucket.forEach((issue, i) => {
      issue.rank = keys[i]!;
    });
  }

  // ---- Resolution dates (04_issues BR-16): the synthesised finish, else the
  // creation time — the same fallback as migration 20261227120000. ----
  const finishedAt = new Map<string, Date>();
  for (const a of auditLogs) {
    if (a.action === "ISSUE_STATUS_CHANGED" && a.createdAt instanceof Date) {
      const after = a.afterData as { category?: string } | undefined;
      if (after?.category === "DONE") finishedAt.set(a.entityId, a.createdAt);
    }
  }
  for (const issue of allIssues) {
    if (issue.status !== "DONE") continue;
    const created = issue.createdAt instanceof Date ? issue.createdAt : NOW;
    issue.resolvedAt = finishedAt.get(issue.id!) ?? created;
  }

  const epics = allIssues.filter((i) => i.type === "EPIC");
  const issues = allIssues.filter((i) => i.type !== "EPIC");

  // ---- Home signals for the owner accounts (rich dashboards). ----
  const recentItems: Prisma.RecentItemCreateManyInput[] = [];
  const favorites: Prisma.FavoriteCreateManyInput[] = [];
  let riCounter = 0;
  let favCounter = 0;
  for (const adminId of [GOOGLE_ADMIN_ID, CREDS_ADMIN_ID]) {
    for (const spec of rng.sample(PROJECTS, 3)) {
      favorites.push({
        id: `verus-fav-${favCounter++}`,
        userId: adminId,
        entityType: "PROJECT",
        entityId: `verus-proj-${spec.key}`,
      });
      recentItems.push({
        id: `verus-ri-${riCounter++}`,
        userId: adminId,
        entityType: "PROJECT",
        entityId: `verus-proj-${spec.key}`,
        interactionType: "VIEWED",
        lastInteractedAt: daysAgo(rng.int(0, 5)),
      });
    }
    for (const issue of rng.sample(issues, 12)) {
      recentItems.push({
        id: `verus-ri-${riCounter++}`,
        userId: adminId,
        entityType: "ISSUE",
        entityId: issue.id!,
        interactionType: rng.pick(["VIEWED", "EDITED", "COMMENTED"] as const),
        lastInteractedAt: daysAgo(rng.int(0, 10)),
      });
    }
  }

  const stats: Record<string, number> = {
    users: admins.length + cast.length,
    teams: teams.length,
    memberships: memberships.length,
    projects: projects.length,
    projectMembers: projectMembers.length,
    components: components.length,
    labels: labels.length,
    sprints: sprints.length,
    epics: epics.length,
    issues: issues.length,
    totalIssues: epics.length + issues.length,
    issueComponents: icCounter,
    issueLabels: ilCounter,
    comments: comments.length,
    commentMentions: commentMentions.length,
    workLogs: workLogs.length,
    auditLogs: auditLogs.length,
    recentItems: recentItems.length,
    favorites: favorites.length,
  };

  return {
    org, admins, cast, teams, memberships, projects, workflowStatuses, projectMembers, components, labels, sprints,
    epics, issues, issueComponents, issueLabels, comments, commentMentions, workLogs, auditLogs, recentItems,
    favorites, stats,
  };
}

// Convenience for the writer's summary.
export function summarizeProjects(): Array<Pick<ProjectSpec, "key" | "name" | "shape" | "issueCount">> {
  return PROJECTS.map((p) => ({ key: p.key, name: p.name, shape: p.shape, issueCount: p.issueCount }));
}
