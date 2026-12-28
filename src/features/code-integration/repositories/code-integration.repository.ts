import type { CodeLinkKind, CodeLinkState, CodeProvider, Prisma } from "@prisma/client";
import { insensitiveContains } from "@/shared/lib/insensitive-equals";
import { prisma } from "@/shared/lib/db";

// Code connections and links (ADR-0053). Prisma lives only in
// `*.repository.ts` (Feature Architecture §4).

const connectionSelect = {
  id: true,
  organizationId: true,
  name: true,
  provider: true,
  baseUrl: true,
  active: true,
  onMergeStatusId: true,
  lastEventAt: true,
  createdAt: true,
  // Module 35. Deliberately NOT the credential: this select feeds every admin
  // screen, and a token has no business being one careless spread away from a
  // response body.
  authMode: true,
  backfillDays: true,
} as const;

const linkSelect = {
  id: true,
  issueId: true,
  provider: true,
  kind: true,
  externalId: true,
  title: true,
  url: true,
  state: true,
  authorName: true,
  repository: true,
  pipelineStatus: true,
  occurredAt: true,
} as const;

// id breaks ties, so the order is total and a keyset cursor is stable.
const newestFirst: Prisma.CodeLinkOrderByWithRelationInput[] = [
  { occurredAt: "desc" },
  { id: "desc" },
];

export const CodeIntegrationRepository = {
  list(organizationId: string) {
    return prisma.codeConnection.findMany({
      where: { organizationId, deletedAt: null },
      select: connectionSelect,
      orderBy: [{ createdAt: "desc" }],
    });
  },

  /**
   * The inbound endpoint's only read, and it needs the secret.
   *
   * Selected here and nowhere else — the list query above deliberately cannot
   * see it, so no admin screen can leak it by accident.
   */
  findForWebhook(id: string) {
    return prisma.codeConnection.findFirst({
      where: { id, deletedAt: null },
      select: { ...connectionSelect, secret: true },
    });
  },

  findById(id: string) {
    return prisma.codeConnection.findFirst({
      where: { id, deletedAt: null },
      select: connectionSelect,
    });
  },

  countForOrg(organizationId: string) {
    return prisma.codeConnection.count({ where: { organizationId, deletedAt: null } });
  },

  create(data: {
    organizationId: string;
    name: string;
    provider: CodeProvider;
    baseUrl: string;
    secret: string;
    actorId: string;
  }) {
    const { actorId, ...fields } = data;
    return prisma.codeConnection.create({
      data: { ...fields, createdBy: actorId, updatedBy: actorId },
      select: connectionSelect,
    });
  },

  update(
    id: string,
    data: {
      name?: string;
      active?: boolean;
      onMergeStatusId?: string | null;
      baseUrl?: string;
      backfillDays?: number;
    },
    actorId: string,
  ) {
    return prisma.codeConnection.update({
      where: { id },
      data: { ...data, updatedBy: actorId },
      select: connectionSelect,
    });
  },

  /** Flipped by the install flow, not by an admin form (ADR-0054 §1). */
  setAuthMode(id: string, authMode: "WEBHOOK_ONLY" | "APP") {
    return prisma.codeConnection.updateMany({ where: { id }, data: { authMode } });
  },

  softDelete(id: string, actorId: string) {
    return prisma.codeConnection.update({
      where: { id },
      data: { deletedAt: new Date(), active: false, updatedBy: actorId },
      select: { id: true },
    });
  },

  touch(id: string) {
    return prisma.codeConnection.updateMany({
      where: { id },
      data: { lastEventAt: new Date() },
    });
  },

  /** Project keys in one org — the filter that stops `UTF-8` linking (BR-3). */
  async projectKeys(organizationId: string): Promise<string[]> {
    const rows = await prisma.project.findMany({
      where: { organizationId, deletedAt: null },
      select: { key: true },
    });
    return rows.map((row) => row.key);
  },

  /**
   * Resolve issue keys to ids, scoped to one organization (BR-9).
   *
   * The org scope is the tenant boundary: a webhook from one company's GitLab
   * naming `VWP-1` must never touch another company's VWP-1.
   */
  findIssuesByKeys(organizationId: string, keys: string[]) {
    if (keys.length === 0) return Promise.resolve([]);
    return prisma.issue.findMany({
      where: {
        key: { in: keys },
        deletedAt: null,
        project: { organizationId },
      },
      select: { id: true, key: true, projectId: true, statusId: true, version: true },
    });
  },

  /**
   * Upsert one link (BR-5).
   *
   * On the natural key, so a redelivered webhook updates rather than
   * duplicates — providers retry, and a panel listing the same merge request
   * four times is one nobody trusts.
   */
  upsertLink(data: {
    issueId: string;
    connectionId: string;
    provider: CodeProvider;
    kind: CodeLinkKind;
    externalId: string;
    title: string;
    url: string;
    state: CodeLinkState;
    authorName?: string | null;
    repository: string;
    occurredAt: Date;
  }) {
    const { issueId, provider, kind, externalId, ...rest } = data;
    return prisma.codeLink.upsert({
      where: {
        issueId_provider_kind_externalId: { issueId, provider, kind, externalId },
      },
      create: { issueId, provider, kind, externalId, ...rest },
      // Title and state change over the life of a merge request; the panel
      // shows what is true now, not a history of notifications (BR-6).
      update: {
        title: rest.title,
        url: rest.url,
        state: rest.state,
        authorName: rest.authorName ?? null,
        occurredAt: rest.occurredAt,
      },
      select: linkSelect,
    });
  },

  /**
   * Attach a pipeline result to every link the event is about (BR-17): the
   * branch it ran on, the merge requests the provider named, the commit it ran
   * for.
   *
   * Scoped to one connection AND one repository: `main` and a short sha prefix
   * are not unique across repositories, and a green build in one service must
   * not paint a chip on another's.
   */
  setPipelineStatus(
    connectionId: string,
    repository: string,
    target: { ref: string; sha?: string; mergeRequestIds: string[] },
    status: string,
  ) {
    const about: Prisma.CodeLinkWhereInput[] = [
      { kind: "BRANCH", externalId: target.ref },
    ];
    if (target.mergeRequestIds.length > 0) {
      about.push({ kind: "MERGE_REQUEST", externalId: { in: target.mergeRequestIds } });
    }
    if (target.sha) about.push({ kind: "COMMIT", externalId: target.sha });
    return prisma.codeLink.updateMany({
      where: { connectionId, repository, OR: about },
      data: { pipelineStatus: status },
    });
  },

  listForIssue(issueId: string) {
    return prisma.codeLink.findMany({
      where: { issueId },
      select: linkSelect,
      orderBy: newestFirst,
    });
  },

  /**
   * One page, keyset on (occurredAt, id) — both, because a push stamps every
   * branch and commit it carries with timestamps that can collide, and a cursor
   * on occurredAt alone would skip or repeat rows that share one (BR-16).
   */
  pageForIssue(
    issueId: string,
    filter: {
      kind?: CodeLinkKind;
      q?: string;
      repository?: string;
      after?: { occurredAt: Date; id: string };
    },
    take: number,
  ) {
    const and: Prisma.CodeLinkWhereInput[] = [{ issueId }];
    if (filter.kind) and.push({ kind: filter.kind });
    if (filter.repository) and.push({ repository: filter.repository });
    if (filter.q) {
      and.push({
        OR: [
          { title: insensitiveContains(filter.q) },
          { externalId: insensitiveContains(filter.q) },
        ],
      });
    }
    if (filter.after) {
      and.push({
        OR: [
          { occurredAt: { lt: filter.after.occurredAt } },
          { occurredAt: filter.after.occurredAt, id: { lt: filter.after.id } },
        ],
      });
    }
    return prisma.codeLink.findMany({
      where: { AND: and },
      select: linkSelect,
      orderBy: newestFirst,
      take,
    });
  },

  /** The repository filter's options; not narrowed by q, so the list doesn't shrink as you type. */
  async repositoriesForIssue(issueId: string, kind?: CodeLinkKind): Promise<string[]> {
    const rows = await prisma.codeLink.groupBy({
      by: ["repository"],
      where: { issueId, ...(kind ? { kind } : {}) },
      orderBy: { repository: "asc" },
    });
    return rows.map((row) => row.repository);
  },

  countByKindForIssue(issueId: string) {
    return prisma.codeLink.groupBy({
      by: ["kind"],
      where: { issueId },
      _count: { _all: true },
    });
  },

  newestForIssue(issueId: string, kind: CodeLinkKind, take: number) {
    return prisma.codeLink.findMany({
      where: { issueId, kind },
      select: linkSelect,
      orderBy: newestFirst,
      take,
    });
  },

  countForIssues(issueIds: string[]) {
    return prisma.codeLink.groupBy({
      by: ["issueId"],
      where: { issueId: { in: issueIds } },
      _count: { _all: true },
    });
  },
};

export type CodeConnectionRow = Prisma.CodeConnectionGetPayload<{
  select: typeof connectionSelect;
}>;
export type CodeLinkRow = Prisma.CodeLinkGetPayload<{ select: typeof linkSelect }>;
