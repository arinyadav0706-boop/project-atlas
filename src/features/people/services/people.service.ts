import { ProjectService } from "@/features/projects/services/project.service";
import { NotFoundError, ValidationError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { PeopleRepository } from "@/features/people/repositories/people.repository";
import type { PeopleQuery } from "@/features/people/validation/people.schemas";
import type { PeoplePage, PersonDto, PersonProjectRole } from "@/features/people/types/people.types";

interface PersonRow {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  teamMemberships: { team: { id: string; name: string } }[];
  projectMemberships?: { role: PersonProjectRole }[];
}

export function toPersonDto(row: PersonRow): PersonDto {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatarUrl: row.avatarUrl,
    team: row.teamMemberships[0]?.team ?? null,
    projectRole: row.projectMemberships?.[0]?.role ?? null,
  };
}

export const PeopleService = {
  // Any active member may read the directory (ADR-0101 §1): names and emails
  // are already on every project's member list, which BR-7 opens to everyone.
  // `requireActor` has already refused a deactivated caller.
  async search(actor: Actor, query: PeopleQuery): Promise<PeoplePage> {
    if (query.projectId) {
      const project = await ProjectService.getContext(query.projectId);
      if (!project || project.organizationId !== actor.organizationId) {
        throw new NotFoundError("Project not found.");
      }
    }
    const after = query.cursor
      ? await PeopleRepository.cursorRow(query.cursor, actor.organizationId)
      : undefined;
    if (after === null) {
      throw new ValidationError("That page link has expired. Search again.");
    }
    const rows = await PeopleRepository.search({
      organizationId: actor.organizationId,
      q: query.q || undefined,
      after,
      take: query.limit + 1,
      projectId: query.projectId,
    });
    const page = rows.slice(0, query.limit);
    return {
      items: page.map(toPersonDto),
      nextCursor: rows.length > query.limit ? (page[page.length - 1]?.id ?? null) : null,
    };
  },
};
