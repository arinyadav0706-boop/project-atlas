"use client";

import { useState } from "react";
import { useEpicSearch } from "@/features/issues/hooks/use-epic-search";
import { epicListIsCurrent } from "@/features/issues/lib/epic-search";
import { Picker, type PickerOption } from "./create-issue-controls";
import { TypeToFindMore } from "./epic-menu-items";
import type { EpicListDto, EpicSummaryDto } from "@/features/issues/types/issue.types";

const toOption = (e: EpicSummaryDto): PickerOption => ({ value: e.id, label: e.title, keywords: e.key });

/**
 * Create's Epic field (04_issues BR-12). The first page came with the
 * dialog's options, naming a starting epic; past it the words typed are
 * searched on the server (PERF-30).
 */
export function CreateEpicPicker({
  id,
  projectId,
  page,
  value,
  onChange,
  display,
}: {
  id: string;
  projectId: string;
  page: EpicListDto;
  value: string | null;
  onChange: (epicId: string | null) => void;
  display: (title: string) => React.ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<EpicSummaryDto | null>(null);
  const search = useEpicSearch(projectId, query, { enabled: true, initial: page });
  const chosen =
    value === null
      ? null
      : picked?.id === value
        ? picked
        : (page.epics.find((e) => e.id === value) ?? null);
  const stale = query.trim() !== "" && !epicListIsCurrent(search, query);

  return (
    <Picker
      id={id}
      value={value}
      searchable
      searchPlaceholder="Find an epic"
      clearLabel="None"
      placeholder="None"
      empty={
        search.status === "error"
          ? "Couldn't search epics"
          : search.capped && search.settledQuery
            ? `No epics match “${search.settledQuery}”`
            : "No epics in this project"
      }
      options={search.epics.map(toOption)}
      selected={chosen ? toOption(chosen) : null}
      onSearch={setQuery}
      stale={stale}
      footer={search.hasMore ? <TypeToFindMore className="px-3 text-[13px]" /> : null}
      display={chosen ? display(chosen.title) : undefined}
      onChange={(next) => {
        setPicked(search.epics.find((e) => e.id === next) ?? null);
        onChange(next);
      }}
    />
  );
}
