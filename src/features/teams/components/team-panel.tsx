"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { UserAvatar } from "@/shared/components/ui/avatar";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/shared/components/ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { CountPill, PillSelect } from "@/shared/components/settings/settings-parts";
import { FieldError } from "@/features/admin/components/admin-parts";
import { selfAndDescendants } from "@/features/teams/lib/team-tree";
import type {
  TeamDetailDto,
  TeamListItemDto,
  TeamManagerDto,
} from "@/features/teams/types/team.types";
import { LazyPersonPicker, warmPersonPicker } from "@/features/people/components/lazy-person-picker";
import { escapeClearsSearch, teamMemberReason } from "@/features/people/lib/person-picker";
import type { PersonDto } from "@/features/people/types/people.types";

export type PanelTarget = { mode: "create" } | { mode: "edit"; teamId: string };

const LABEL = "text-xs font-semibold text-[#2E3440] dark:text-foreground-soft";
const FIELD =
  "h-[38px] w-full rounded-[10px] border border-[#E8EAED] bg-surface px-3.5 text-[13px] text-[#0B0D12] outline-none focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 aria-[invalid=true]:border-[#E8706E] dark:border-border dark:text-foreground";
const MUTED = "text-[#5F6672] dark:text-muted-foreground";
const ROUND_X =
  "inline-flex shrink-0 items-center justify-center rounded-full text-[#5F6672] transition-colors hover:bg-[#F1F3F5] hover:text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground";
// Stitch 24f's own blue; white on it is 5.0:1.
const BLUE_BUTTON =
  "inline-flex shrink-0 items-center justify-center rounded-full bg-[#276ECA] font-semibold text-white transition-colors hover:bg-[#1F63B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";
const FIRST_MEMBERS = 10;
const NONE = "";

// Stitch 24f: one side panel for Edit team and + New team. Name, manager and
// parent wait for Save; adding or removing a member happens at once.
export function TeamPanel({
  target,
  teams,
  onClose,
  onTarget,
  onDelete,
  onChanged,
}: {
  target: PanelTarget | null;
  teams: TeamListItemDto[];
  onClose: () => void;
  onTarget: (target: PanelTarget) => void;
  onDelete: (team: TeamListItemDto) => void;
  onChanged: () => void;
}) {
  const team =
    target?.mode === "edit" ? (teams.find((t) => t.id === target.teamId) ?? null) : null;
  // Keyed so each opening starts from the team as it is now.
  const key = target ? (target.mode === "edit" ? target.teamId : "new") : "closed";

  return (
    <Drawer open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent
        closeButton={false}
        overlayClassName="bg-[rgba(16,24,40,0.24)]"
        className="w-[440px] max-w-[100vw] rounded-l-3xl border-0 bg-surface shadow-[0_12px_32px_rgba(16,24,40,0.12)] duration-[240ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:animate-none"
      >
        {target && (
          <PanelBody
            key={key}
            mode={target.mode}
            team={team}
            teams={teams}
            onClose={onClose}
            onCreated={(id) => {
              onChanged();
              onTarget({ mode: "edit", teamId: id });
            }}
            onDelete={onDelete}
            onChanged={onChanged}
          />
        )}
      </DrawerContent>
    </Drawer>
  );
}

function PanelBody({
  mode,
  team,
  teams,
  onClose,
  onCreated,
  onDelete,
  onChanged,
}: {
  mode: PanelTarget["mode"];
  team: TeamListItemDto | null;
  teams: TeamListItemDto[];
  onClose: () => void;
  onCreated: (id: string) => void;
  onDelete: (team: TeamListItemDto) => void;
  onChanged: () => void;
}) {
  const [name, setName] = useState(team?.name ?? "");
  const [manager, setManager] = useState<TeamManagerDto | null>(team?.manager ?? null);
  const [parentId, setParentId] = useState<string>(team?.parentTeamId ?? NONE);
  const [nameError, setNameError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  // A team missing from the list was deleted elsewhere; edit mode then has
  // nothing to show.
  const editing = mode === "edit" && team !== null;

  // The parent picker hides the team and everything under it (BR-4).
  const parentChoices = useMemo(() => {
    const hidden = team ? selfAndDescendants(team.id, teams) : new Set<string>();
    return teams
      .filter((t) => !hidden.has(t.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [team, teams]);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Team name is required");
      return;
    }
    if (trimmed.length > 80) {
      setNameError("Team name can be at most 80 characters");
      return;
    }
    setSaving(true);
    const body = {
      name: trimmed,
      managerId: manager?.id ?? null,
      parentTeamId: parentId || null,
    };
    try {
      if (editing && team) {
        await apiRequest(`/api/admin/teams/${team.id}`, { method: "PATCH", body });
        toast.success("Team updated");
        onChanged();
        onClose();
      } else {
        const created = await apiRequest<{ id: string }>("/api/admin/teams", {
          method: "POST",
          body,
        });
        toast.success(`${trimmed} created — add its members here`);
        onCreated(created.id);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the team.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="flex shrink-0 items-center justify-between border-b border-[#E8EAED] px-6 py-5 dark:border-border">
        <DrawerTitle className="text-lg font-semibold tracking-[-0.01em] text-[#16181D] dark:text-foreground">
          {editing ? "Edit team" : "New team"}
        </DrawerTitle>
        <DrawerDescription className="sr-only">
          {editing ? `Name, manager, parent team and members of ${team?.name}.` : "Name, manager and parent team."}
        </DrawerDescription>
        <DrawerClose aria-label="Close panel" className={cn(ROUND_X, "size-8")}>
          <MaterialSymbol name={ms.close} size={20} />
        </DrawerClose>
      </div>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="team-name" className={LABEL}>
            Name
          </label>
          <input
            id="team-name"
            value={name}
            autoFocus={!editing}
            maxLength={80}
            aria-invalid={Boolean(nameError)}
            onChange={(e) => {
              setName(e.target.value);
              setNameError(undefined);
            }}
            placeholder="e.g. Platform"
            className={FIELD}
          />
          <FieldError message={nameError} />
        </div>

        <div className="flex flex-col gap-1.5">
          <span id="team-manager-label" className={LABEL}>
            Manager
          </span>
          <ManagerField labelledBy="team-manager-label" value={manager} onChange={setManager} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="team-parent" className={LABEL}>
            Parent team
          </label>
          <PillSelect
            id="team-parent"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            icon={ms.keyboard_arrow_down}
            iconSize={18}
            iconClassName={cn("right-3", MUTED)}
            className="w-full"
            selectClassName={cn(FIELD, "pr-9")}
            aria-describedby={editing ? "team-parent-help" : undefined}
          >
            <option value={NONE}>No parent team</option>
            {parentChoices.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </PillSelect>
          {editing && (
            <span id="team-parent-help" className={cn("text-xs", MUTED)}>
              {team?.name} and the teams under it can&apos;t be picked.
            </span>
          )}
        </div>

        {editing && team && <Members team={team} onChanged={onChanged} />}
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-[#E3E5E9] px-6 py-4 dark:border-border">
        {editing && team ? (
          <button
            type="button"
            onClick={() => onDelete(team)}
            className="inline-flex items-center gap-1.5 rounded text-[13px] font-semibold text-[#C2413F] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-danger-text"
          >
            <MaterialSymbol name={ms.delete} size={18} />
            <span>Delete team</span>
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <DrawerClose
            type="button"
            className="h-9 rounded-full border border-[#E8EAED] bg-surface px-4 text-[13px] font-semibold text-[#2E3440] transition-colors hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground-soft dark:hover:bg-muted"
          >
            Cancel
          </DrawerClose>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className={cn(BLUE_BUTTON, "h-9 px-4 text-[13px]")}
          >
            {saving ? "Saving…" : editing ? "Save changes" : "Create team"}
          </button>
        </div>
      </div>
    </>
  );
}

// The manager field: the chosen person with a ×, or "No manager"; a click
// opens the person picker (ADR-0101), which lists people at once.
function ManagerField({
  labelledBy,
  value,
  onChange,
}: {
  labelledBy: string;
  value: TeamManagerDto | null;
  onChange: (manager: TeamManagerDto | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <div className="flex h-[38px] w-full items-center rounded-[10px] border border-[#E8EAED] bg-surface pl-2.5 pr-1.5 focus-within:border-[#2F7EDA] dark:border-border">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-labelledby={`${labelledBy} ${labelledBy}-value`}
            onPointerEnter={warmPersonPicker}
            onFocus={warmPersonPicker}
            className="flex h-full min-w-0 flex-1 items-center gap-2 rounded text-left focus-visible:outline-none"
          >
            {value ? (
              <>
                <UserAvatar name={value.name} src={value.avatarUrl} className="size-6 text-[10px] font-semibold" />
                <span id={`${labelledBy}-value`} className="truncate text-[13px] font-medium text-[#0B0D12] dark:text-foreground">
                  {value.name}
                </span>
              </>
            ) : (
              <span id={`${labelledBy}-value`} className={cn("pl-1 text-[13px]", MUTED)}>
                No manager
              </span>
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[392px] rounded-[20px] p-2.5"
          onEscapeKeyDown={(event) => escapeClearsSearch(event.target) && event.preventDefault()}
        >
          <LazyPersonPicker
            label="Search people for manager"
            autoFocus
            selected={value ? [value] : []}
            onPick={(person) => {
              onChange({ id: person.id, name: person.name, avatarUrl: person.avatarUrl });
              close();
            }}
            onEscape={close}
            listClassName="border-0"
          />
        </PopoverContent>
      </Popover>
      {value && (
        <button
          type="button"
          aria-label={`Remove ${value.name} as manager`}
          onClick={() => onChange(null)}
          className={cn(ROUND_X, "size-6")}
        >
          <MaterialSymbol name={ms.close} size={16} />
        </button>
      )}
    </div>
  );
}

function Members({
  team,
  onChanged,
}: {
  team: TeamListItemDto;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<TeamDetailDto | null>(null);
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setDetail(await apiRequest<TeamDetailDto>(`/api/admin/teams/${team.id}`, { method: "GET" }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't load the members.");
    }
  }

  useEffect(() => {
    let live = true;
    apiRequest<TeamDetailDto>(`/api/admin/teams/${team.id}`, { method: "GET" })
      .then((d) => live && setDetail(d))
      .catch((error: unknown) =>
        toast.error(error instanceof Error ? error.message : "Couldn't load the members."),
      );
    return () => {
      live = false;
    };
  }, [team.id]);

  const memberIds = useMemo(() => new Set(detail?.members.map((m) => m.userId) ?? []), [detail]);
  // Someone added a moment ago may still carry their old team in the list.
  const unavailable = useCallback(
    (person: PersonDto) =>
      memberIds.has(person.id) ? "Already in this team" : teamMemberReason(person, team.id),
    [memberIds, team.id],
  );

  async function add(user: PersonDto) {
    setAdding(false);
    setBusy(true);
    try {
      await apiRequest(`/api/admin/teams/${team.id}/members`, {
        method: "POST",
        body: { userId: user.id },
      });
      toast.success(
        user.team && user.team.id !== team.id
          ? `${user.name} moved from ${user.team.name}`
          : `${user.name} added`,
      );
      await load();
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't add the member.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(userId: string, name: string) {
    setBusy(true);
    try {
      await apiRequest(`/api/admin/teams/${team.id}/members/${userId}`, { method: "DELETE" });
      toast.success(`${name} removed`);
      await load();
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't remove the member.");
    } finally {
      setBusy(false);
    }
  }

  const members = detail?.members ?? [];
  const shown = showAll ? members : members.slice(0, FIRST_MEMBERS);

  return (
    <section aria-labelledby="team-members-heading" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h3 id="team-members-heading" className="text-[13px] font-semibold text-[#0B0D12] dark:text-foreground">
          Members
        </h3>
        <CountPill className="flex h-5 items-center px-2">{detail ? members.length : team.memberCount}</CountPill>
      </div>

      <Popover open={adding} onOpenChange={setAdding}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={busy}
            onPointerEnter={warmPersonPicker}
            onFocus={warmPersonPicker}
            className="flex h-9 w-full items-center gap-2 rounded-full border border-[#E8EAED] bg-[#F8F9FA] px-3.5 text-left text-[13px] font-medium text-[#2E3440] transition-colors hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60 dark:border-border dark:bg-surface-sunken dark:text-foreground-soft dark:hover:bg-muted"
          >
            <MaterialSymbol name={ms.person_add} size={17} className={MUTED} />
            Add member
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[392px] rounded-[20px] p-2.5"
          onEscapeKeyDown={(event) => escapeClearsSearch(event.target) && event.preventDefault()}
        >
          <LazyPersonPicker
            label={`Search people to add to ${team.name}`}
            autoFocus
            selected={[]}
            onPick={(person) => void add(person)}
            unavailable={unavailable}
            onEscape={() => setAdding(false)}
            listClassName="border-0"
          />
          <p className={cn("px-1.5 pt-1.5 text-[11px]", MUTED)}>
            Someone in another team moves here when added.
          </p>
        </PopoverContent>
      </Popover>

      {!detail ? (
        <p className={cn("text-[13px]", MUTED)}>Loading members…</p>
      ) : members.length === 0 ? (
        <p className={cn("text-[13px]", MUTED)}>No members yet. Use Add member to add someone.</p>
      ) : (
        <ul aria-label={`Members of ${team.name}`} className="flex flex-col">
          {shown.map((m) => (
            <li
              key={m.userId}
              className="flex h-11 items-center justify-between border-b border-[#F1F3F5] dark:border-border"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <UserAvatar name={m.name} src={m.avatarUrl} className="size-[26px] text-[10px] font-semibold" />
                <span className="truncate text-[13px] font-medium text-[#2E3440] dark:text-foreground-soft">
                  {m.name}
                </span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => remove(m.userId, m.name)}
                aria-label={`Remove ${m.name}`}
                className={cn(ROUND_X, "size-[26px]")}
              >
                <MaterialSymbol name={ms.close} size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {detail && !showAll && members.length > FIRST_MEMBERS && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="self-start rounded text-xs font-semibold text-[#1C6EC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
        >
          View all {members.length}
        </button>
      )}
    </section>
  );
}
